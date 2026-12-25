import { Extension, type Editor } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin, TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

const selecting = new WeakSet<EditorView>()
export const nativeTextSelectionActive = (view: EditorView) => selecting.has(view)

export type SelectedTextMenuRequest = {
  editor: Editor
  doc: ProseMirrorNode
  selection: TextSelection
  x: number
  y: number
}

const managedTextBlock = '.record-body p, .record-signature-box p, .record-section-title'
const textControls = 'button,input,select,textarea,[contenteditable=false],[data-print-hidden],.handle,[data-rm-pagination]'

function visualLineStart(view: EditorView, block: Element, x: number, y: number): number | null {
  const doc = view.dom.ownerDocument
  const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT, {
    acceptNode: node => node.parentElement?.closest(textControls) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  })
  const range = doc.createRange()
  let first: { text: Text; rect: DOMRect } | undefined
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) {
    range.selectNodeContents(text)
    for (const rect of range.getClientRects()) {
      if (rect.height > 0 && rect.top <= y && y <= rect.bottom && (!first || rect.left < first.rect.left)) first = { text, rect }
    }
  }
  if (!first || x > first.rect.left + 0.5) return null
  const { text, rect } = first
  // A single text node can cover several visual lines. Find where this line first appears in its prefix.
  range.setStart(text, 0)
  let low = 1, high = text.length
  const lineY = (rect.top + rect.bottom) / 2
  while (low < high) {
    const middle = (low + high) >>> 1
    range.setEnd(text, middle)
    if ([...range.getClientRects()].some(part => part.height > 0 && part.top <= lineY && lineY <= part.bottom)) high = middle
    else low = middle + 1
  }
  return view.posAtDOM(text, low - 1, 1)
}

function selectedRange(view: EditorView, selection: TextSelection) {
  const start = view.domAtPos(selection.from, 1), end = view.domAtPos(selection.to, -1)
  const range = view.dom.ownerDocument.createRange()
  range.setStart(start.node, start.offset)
  range.setEnd(end.node, end.offset)
  return range
}

/** Defer layout work while the browser is extending a native text selection. */
export const NativeTextSelection = Extension.create<{ onTextMenu?: (request: SelectedTextMenuRequest) => void }>({
  name: 'documentNativeTextSelection',
  addOptions: () => ({}),
  addProseMirrorPlugins() {
    const { editor } = this
    const { onTextMenu } = this.options
    return [new Plugin({ view(view) {
      const ownerWindow = view.dom.ownerDocument.defaultView!
      let frame = 0
      let destroyed = false
      let pointerType = 'mouse'
      let mouseAnchor: { position: number; head: number; x: number; y: number; doc: ProseMirrorNode } | null = null
      let selectionFrame = 0
      const blockOnRow = (root: Element, x: number, y: number) => [...root.querySelectorAll(managedTextBlock)].find(candidate => {
        const rect = candidate.getBoundingClientRect()
        return x <= rect.right && rect.top <= y && y <= rect.bottom
      }) ?? null
      const managedBlockAt = (x: number, y: number) => {
        const target = view.dom.ownerDocument.elementFromPoint(x, y)
        if (!target || !view.dom.contains(target)) return mouseAnchor ? blockOnRow(view.dom, x, y) : null
        if (target.closest(textControls)) return null
        const block = target.closest(managedTextBlock)
        if (block) return block
        if (target !== view.dom && !target.matches('.record-body,.record-signature-box')) return null
        return blockOnRow(target, x, y)
      }
      const positionAt = (x: number, y: number, block = managedBlockAt(x, y)) => {
        const edge = block && visualLineStart(view, block, x, y)
        return edge ?? view.posAtCoords({ left: x, top: y })?.pos ?? null
      }
      const selectionAtPoint = (x: number, y: number) => {
        const { selection } = view.state
        if (!onTextMenu || !view.editable || view.composing || !(selection instanceof TextSelection) || selection.empty) return null
        return [...selectedRange(view, selection).getClientRects()].some(rect =>
          rect.width > 0 && rect.left - 1 <= x && x <= rect.right + 1 && rect.top <= y && y <= rect.bottom,
        ) ? selection : null
      }
      const contextMenu = (event: MouseEvent) => {
        if (event.target instanceof Element && event.target.closest(textControls)) return
        const selection = selectionAtPoint(event.clientX, event.clientY)
        if (!selection) return
        event.preventDefault()
        onTextMenu?.({ editor, doc: view.state.doc, selection, x: event.clientX, y: event.clientY })
      }
      const keyDown = (event: KeyboardEvent) => {
        if (!onTextMenu || !view.editable || view.composing || !(event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) return
        const { selection, doc } = view.state
        if (!(selection instanceof TextSelection) || selection.empty) return
        event.preventDefault()
        const { left: x, bottom: y } = view.coordsAtPos(selection.head)
        onTextMenu({ editor, doc, selection, x, y })
      }
      const setSelection = (anchor: number, head: number) => {
        const doc = view.state.doc
        const next = TextSelection.between(doc.resolve(anchor), doc.resolve(head))
        if (!next.eq(view.state.selection)) view.dispatch(view.state.tr.setSelection(next).setMeta('addToHistory', false))
      }
      const selectAt = (x: number, y: number) => {
        if (!mouseAnchor || view.state.doc !== mouseAnchor.doc) { mouseAnchor = null; return }
        const head = x === mouseAnchor.x && y === mouseAnchor.y ? mouseAnchor.head : positionAt(x, y)
        if (head !== null) setSelection(mouseAnchor.position, head)
      }
      const canvasViewport = () => view.dom.closest<HTMLElement>('.de-canvas-host')
      const visibleY = (y: number, viewport: HTMLElement | null) => {
        if (!viewport) return y
        const { top, bottom } = viewport.getBoundingClientRect()
        return Math.max(top + 1, Math.min(bottom - 1, y))
      }
      const mouseDown = (event: MouseEvent) => {
        const target = event.target instanceof Element ? event.target : null
        if (!target || target.closest(textControls)) return
        if ((event.button === 2 || (event.button === 0 && event.ctrlKey)) && selectionAtPoint(event.clientX, event.clientY)) {
          event.preventDefault()
          return
        }
        mouseAnchor = null
        if (pointerType !== 'mouse' || event.button !== 0 || event.detail !== 1 || event.ctrlKey || event.metaKey || !view.editable || view.composing) return
        const block = managedBlockAt(event.clientX, event.clientY)
        if (!block && !target.closest('.record-signature-box')) return
        const position = positionAt(event.clientX, event.clientY, block)
        if (position === null) return
        event.preventDefault()
        mouseAnchor = { position: event.shiftKey ? view.state.selection.anchor : position, head: position, x: event.clientX, y: event.clientY, doc: view.state.doc }
        view.focus()
        setSelection(mouseAnchor.position, position)
      }
      const move = (event: PointerEvent) => {
        if (!mouseAnchor || !(event.buttons & 1)) return
        ownerWindow.cancelAnimationFrame(selectionFrame)
        const { clientX, clientY } = event
        const extend = () => {
          if (!mouseAnchor) return
          const viewport = canvasViewport()
          const y = visibleY(clientY, viewport)
          const scrollTop = viewport?.scrollTop
          if (viewport && y !== clientY) viewport.scrollTop += Math.max(-24, Math.min(24, clientY - y))
          selectAt(clientX, y)
          if (viewport && viewport.scrollTop !== scrollTop) selectionFrame = ownerWindow.requestAnimationFrame(extend)
        }
        selectionFrame = ownerWindow.requestAnimationFrame(extend)
      }
      const start = (event: PointerEvent) => {
        if (event.button !== 0 || !event.isPrimary || view.dom.contentEditable !== 'true') return
        if (event.target instanceof Element && event.target.closest(textControls)) return
        ownerWindow.cancelAnimationFrame(frame)
        pointerType = event.pointerType
        selecting.add(view)
      }
      const finish = (event?: Event) => {
        if (!selecting.has(view)) return
        ownerWindow.cancelAnimationFrame(selectionFrame)
        if (event?.type === 'pointerup' && mouseAnchor) {
          const { clientX, clientY } = event as PointerEvent
          selectAt(clientX, visibleY(clientY, canvasViewport()))
        }
        else if (event?.type === 'pointerup' && pointerType === 'mouse' && event.target instanceof Element && event.target.closest('.record-body')) {
          const selection = view.dom.ownerDocument.getSelection()
          if (selection?.anchorNode && selection.focusNode && view.dom.contains(selection.anchorNode) && view.dom.contains(selection.focusNode)) {
            // Commit the browser's range before focusing a toolbar can hide it from selectionchange.
            const anchor = view.posAtDOM(selection.anchorNode, selection.anchorOffset)
            const head = view.posAtDOM(selection.focusNode, selection.focusOffset)
            setSelection(anchor, head)
          }
        }
        // A managed mouse selection is already committed. Deferring its transaction
        // can restore an old caret after an immediate arrow key or text input.
        const managed = !!mouseAnchor
        mouseAnchor = null
        ownerWindow.cancelAnimationFrame(frame)
        const complete = () => {
          selecting.delete(view)
          if (!destroyed) view.dispatch(view.state.tr.setMeta('document-native-selection-finished', true).setMeta('addToHistory', false))
        }
        if (managed) complete()
        else frame = ownerWindow.requestAnimationFrame(complete)
      }
      view.dom.addEventListener('pointerdown', start, true)
      view.dom.addEventListener('mousedown', mouseDown, true)
      view.dom.addEventListener('contextmenu', contextMenu, true)
      view.dom.addEventListener('keydown', keyDown, true)
      ownerWindow.addEventListener('pointermove', move)
      ownerWindow.addEventListener('pointerup', finish, true)
      ownerWindow.addEventListener('pointercancel', finish, true)
      ownerWindow.addEventListener('blur', finish)
      return { destroy() {
        destroyed = true
        selecting.delete(view)
        ownerWindow.cancelAnimationFrame(frame)
        ownerWindow.cancelAnimationFrame(selectionFrame)
        view.dom.removeEventListener('pointerdown', start, true)
        view.dom.removeEventListener('mousedown', mouseDown, true)
        view.dom.removeEventListener('contextmenu', contextMenu, true)
        view.dom.removeEventListener('keydown', keyDown, true)
        ownerWindow.removeEventListener('pointermove', move)
        ownerWindow.removeEventListener('pointerup', finish, true)
        ownerWindow.removeEventListener('pointercancel', finish, true)
        ownerWindow.removeEventListener('blur', finish)
      } }
    } })]
  },
})
