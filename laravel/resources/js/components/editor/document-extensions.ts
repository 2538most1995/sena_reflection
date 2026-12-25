import { Extension, Node, mergeAttributes, type CommandProps, type JSONContent } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import interact from 'interactjs'
import type { DocumentObject } from '@/lib/document-model'
import type { SignatureImagePlacement } from '@/lib/document-signatures'
import type { IndentTarget } from '../../lib/document-indent'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    documentParagraph: {
      insertRecordParagraph: () => ReturnType
      insertRecordLineBreak: () => ReturnType
      insertDocumentTab: () => ReturnType
      setParagraphSpacing: (before: number, after: number) => ReturnType
      setParagraphLineHeight: (height: number) => ReturnType
      setParagraphIndent: (millimeters: number) => ReturnType
      increaseIndent: () => ReturnType
      decreaseIndent: () => ReturnType
    }
    documentPageBreak: { insertPageBreak: () => ReturnType }
  }
}

export const ParagraphFormatting = Extension.create({
  name: 'documentParagraph',
  onCreate() {
    if (!this.editor.isEditable) return
    this.editor.commands.command(({ tr }) => {
      tr.doc.descendants((node, position) => {
        if (['paragraph', 'heading'].includes(node.type.name) && !node.attrs.id) tr.setNodeMarkup(position, undefined, { ...node.attrs, id: crypto.randomUUID() })
      })
      tr.setMeta('addToHistory', false)
      return true
    })
  },
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        id: { default: null, keepOnSplit: false, parseHTML: element => element.getAttribute('data-paragraph-id'), renderHTML: attrs => attrs.id ? { 'data-paragraph-id': attrs.id } : {} },
        field: { default: null, parseHTML: element => element.getAttribute('data-record-field'), renderHTML: attrs => attrs.field ? { 'data-record-field': attrs.field } : {} },
        role: { default: null, parseHTML: element => element.getAttribute('data-record-role'), renderHTML: attrs => attrs.role ? { 'data-record-role': attrs.role } : {} },
        firstIndent: { default: null, parseHTML: element => element.hasAttribute('data-first-indent') ? Number(element.getAttribute('data-first-indent')) : null, renderHTML: attrs => attrs.firstIndent !== null ? { 'data-first-indent': Number(attrs.firstIndent), style: `text-indent:${Number(attrs.firstIndent) || 0}px` } : {} },
        recordLine: { default: false, parseHTML: element => element.getAttribute('data-record-line') === '1', renderHTML: attrs => attrs.recordLine ? { 'data-record-line': '1' } : {} },
        lineHeight: { default: null, parseHTML: element => element.style.lineHeight || null, renderHTML: attrs => attrs.lineHeight ? { style: `line-height: ${attrs.lineHeight}` } : {} },
        spaceBefore: { default: 0, parseHTML: element => parseFloat(element.style.marginTop) || 0, renderHTML: attrs => ({ style: `margin-top:${Number(attrs.spaceBefore) || 0}pt` }) },
        spaceAfter: { default: null, parseHTML: element => element.style.marginBottom ? parseFloat(element.style.marginBottom) : null, renderHTML: attrs => attrs.spaceAfter !== null ? { style: `margin-bottom:${Number(attrs.spaceAfter) || 0}pt` } : {} },
        indent: { default: 0, parseHTML: element => parseFloat(element.getAttribute('data-indent') || '') || 0, renderHTML: attrs => ({ 'data-indent': Number(attrs.indent) || 0, style: `margin-left:${Number(attrs.indent) || 0}mm` }) },
        rightIndent: { default: 0, parseHTML: element => Number(element.getAttribute('data-right-indent')) || 0, renderHTML: attrs => attrs.rightIndent ? { 'data-right-indent': Number(attrs.rightIndent), style: `margin-right:${Number(attrs.rightIndent)}mm` } : {} },
        offsetX: { default: 0, parseHTML: element => Number(element.getAttribute('data-record-offset-x')) || 0, renderHTML: attrs => attrs.offsetX ? { 'data-record-offset-x': Number(attrs.offsetX), style: `margin-left:calc(${Number(attrs.indent) || 0}mm + ${Number(attrs.offsetX) || 0}px)` } : {} },
        offsetY: { default: 0, keepOnSplit: false, parseHTML: element => Number(element.getAttribute('data-record-offset-y')) || 0, renderHTML: attrs => attrs.offsetY ? { 'data-record-offset-y': Number(attrs.offsetY), style: `margin-top:calc(${Number(attrs.spaceBefore) || 0}pt + ${Number(attrs.offsetY) || 0}px)` } : {} },
      },
    }]
  },
  addCommands() {
    const update = (values: Record<string, number>) => ({ commands }: CommandProps) => commands.updateAttributes('paragraph', values) && commands.updateAttributes('heading', values)
    return {
      insertRecordParagraph: () => ({ state, editor, chain }) => {
        const { $from, $to } = state.selection
        if (editor.view.composing || !$from.sameParent($to)) return false
        const container = $from.depth > 1 ? $from.node(-1).type.name : null
        const parent = $from.parent
        const managedParagraph = parent.attrs.role === 'recordTitle' || parent.type.name === 'recordSectionTitle'
          || (parent.type.name === 'paragraph' && ['recordBody', 'recordSignature'].includes(container || ''))
        if (!managedParagraph || !editor.can().splitBlock()) return false
        return chain().splitBlock().command(({ tr, dispatch }) => {
          const next = tr.selection.$from
          if (dispatch && next.parent.type.name === 'paragraph') {
            tr.setNodeMarkup(next.before(), undefined, { ...next.parent.attrs, id: crypto.randomUUID(), offsetY: 0, spaceBefore: 0 })
          }
          return true
        }).run()
      },
      insertDocumentTab: () => ({ state, commands, editor }) => {
        const { $from } = state.selection
        if (editor.view.composing || !['paragraph', 'heading', 'recordSectionTitle'].includes($from.parent.type.name)) return false
        for (let depth = $from.depth - 1; depth > 0; depth--) {
          if (['tableCell', 'tableHeader', 'listItem', 'taskItem'].includes($from.node(depth).type.name)) return false
        }
        return commands.insertContent({ type: 'text', text: '\t' })
      },
      insertRecordLineBreak: () => ({ state, commands, editor }) => {
        const { $from, $to } = state.selection
        if (editor.view.composing || !$from.sameParent($to)) return false
        const parent = $from.parent
        const container = $from.depth > 1 ? $from.node(-1).type.name : null
        const isRecordLine = parent.attrs.role === 'recordTitle' || parent.type.name === 'recordSectionTitle'
          || (parent.type.name === 'paragraph' && ['recordBody', 'recordSignature'].includes(container || ''))
        return isRecordLine ? commands.setHardBreak() : false
      },
      setParagraphSpacing: (before, after) => update({ spaceBefore: Math.max(0, before), spaceAfter: Math.max(0, after) }),
      setParagraphLineHeight: height => update({ lineHeight: Math.max(0.7, Math.min(4, height)) }),
      setParagraphIndent: millimeters => update({ indent: Math.max(0, Math.min(120, millimeters)) }),
      increaseIndent: () => ({ commands, editor }) => commands.setParagraphIndent(Number(editor.getAttributes('paragraph').indent ?? editor.getAttributes('heading').indent ?? 0) + 5),
      decreaseIndent: () => ({ commands, editor }) => commands.setParagraphIndent(Number(editor.getAttributes('paragraph').indent ?? editor.getAttributes('heading').indent ?? 0) - 5),
    }
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.insertRecordParagraph(),
      'Shift-Enter': () => this.editor.commands.insertRecordLineBreak() || this.editor.commands.setHardBreak(),
      Tab: () => this.editor.commands.insertDocumentTab(),
    }
  },
  addProseMirrorPlugins() {
    return [new Plugin<IndentTarget[]>({
      key: paragraphIndentPreviewKey,
      state: {
        init: () => [],
        apply: (transaction, previous) => transaction.getMeta(paragraphIndentPreviewKey) ?? (transaction.docChanged ? [] : previous),
      },
      props: { decorations(state) {
        return DecorationSet.create(state.doc, (paragraphIndentPreviewKey.getState(state) || []).flatMap(target => {
          const node = state.doc.nodeAt(target.position)
          if (!node) return []
          return [Decoration.node(target.position, target.position + node.nodeSize, { style: `margin-left:calc(${target.indent}mm + ${Number(node.attrs.offsetX) || 0}px);margin-right:${target.rightIndent}mm;text-indent:${target.firstIndent}px;width:auto` })]
        }))
      } },
    }), new Plugin<ParagraphSpacingTarget[]>({
      key: paragraphSpacingPreviewKey,
      state: { init: () => [], apply: (transaction, previous) => transaction.getMeta(paragraphSpacingPreviewKey) ?? (transaction.docChanged ? [] : previous) },
      props: { decorations(state) {
        return DecorationSet.create(state.doc, (paragraphSpacingPreviewKey.getState(state) || []).flatMap(target => {
          const node = state.doc.nodeAt(target.position)
          return node ? [Decoration.node(target.position, target.position + node.nodeSize, { style: `margin-top:calc(${target.before}pt + ${Number(node.attrs.offsetY) || 0}px);margin-bottom:${target.after}pt` })] : []
        }))
      } },
    }), new Plugin({
      key: new PluginKey('documentParagraphIds'),
      appendTransaction(transactions, _old, state) {
        if (!transactions.some(transaction => transaction.docChanged)) return null
        const transaction = state.tr
        const ids = new Set<string>()
        state.doc.descendants((node, position) => {
          if (!['paragraph', 'heading'].includes(node.type.name)) return
          if (!node.attrs.id || ids.has(node.attrs.id)) {
            const duplicate = ids.has(node.attrs.id)
            const id = crypto.randomUUID()
            transaction.setNodeMarkup(position, undefined, { ...node.attrs, id, ...(duplicate ? { offsetY: 0 } : {}) })
            ids.add(id)
          } else ids.add(node.attrs.id)
        })
        return transaction.docChanged ? transaction.setMeta('addToHistory', false) : null
      },
    })]
  },
})

export const paragraphIndentPreviewKey = new PluginKey<IndentTarget[]>('paragraphIndentPreview')
export type ParagraphSpacingTarget = { position: number; before: number; after: number }
export const paragraphSpacingPreviewKey = new PluginKey<ParagraphSpacingTarget[]>('paragraphSpacingPreview')

export const formattingMarksKey = new PluginKey<DecorationSet>('documentFormattingMarks')

type FormattingMarkKind = 'paragraph' | 'line-break' | 'cell' | 'space' | 'tab'

function formattingMarkDecorations(doc: ProseMirrorNode): DecorationSet {
  const marks: Decoration[] = []
  const marker = (position: number, kind: FormattingMarkKind) => Decoration.widget(position, view => {
    const element = view.dom.ownerDocument.createElement('span')
    element.className = 'document-formatting-mark'
    element.dataset.formattingMark = kind
    element.dataset.markPosition = String(position)
    element.dataset.printHidden = 'true'
    element.setAttribute('aria-hidden', 'true')
    return element
  }, { side: -1, marks: [], key: `${kind}:${position}`, ignoreSelection: true, kind })
  doc.descendants((node, position, parent, index) => {
    if (!node.isTextblock) return
    node.forEach((child, offset) => {
      if (child.type.name === 'hardBreak') marks.push(marker(position + 1 + offset, 'line-break'))
      if (child.isText) {
        for (let index = 0; index < child.text!.length; index++) {
          if (child.text![index] === ' ') marks.push(marker(position + 1 + offset + index, 'space'))
          if (child.text![index] === '\t') marks.push(marker(position + 1 + offset + index, 'tab'))
        }
      }
    })
    const cellEnd = node.type.name === 'recordInfoCell' || (['tableCell', 'tableHeader'].includes(parent?.type.name || '') && index === parent!.childCount - 1)
    marks.push(marker(position + 1 + node.content.size, cellEnd ? 'cell' : 'paragraph'))
  })
  return DecorationSet.create(doc, marks)
}

/** Measure the caret before drawing; the zero-size widgets never change line wrapping or pagination. */
function formattingMarkView(view: EditorView, shouldDefer: () => boolean) {
  const ownerWindow = view.dom.ownerDocument.defaultView!
  let canvas: HTMLElement | null = null
  let frame = 0
  let destroyed = false
  const rangeRect = (from: number, to: number) => {
    const start = view.domAtPos(from, 1), end = view.domAtPos(to, -1)
    const range = view.dom.ownerDocument.createRange()
    range.setStart(start.node, start.offset)
    range.setEnd(end.node, end.offset)
    return [...range.getClientRects()].reverse().find(rect => rect.height > 0 && rect.width > 0)
  }
  const position = () => {
    frame = 0
    if (destroyed || shouldDefer()) return
    const nextCanvas = view.dom.closest<HTMLElement>('[data-document-canvas]')
    if (nextCanvas !== canvas) {
      mutation.disconnect()
      canvas = nextCanvas
      if (canvas) {
        mutation.observe(canvas, { attributes: true, attributeFilter: ['class', 'style'] })
        if (canvas.parentElement) mutation.observe(canvas.parentElement, { attributes: true, attributeFilter: ['style'] })
      }
    }
    if (!canvas?.classList.contains('show-marks')) return
    const canvasRect = canvas.getBoundingClientRect()
    const scale = canvas.offsetWidth ? canvasRect.width / canvas.offsetWidth : 1
    if (!scale) return
    const measurements = [...view.dom.querySelectorAll<HTMLElement>('.document-formatting-mark')].map(element => {
      const at = Number(element.dataset.markPosition)
      if (!Number.isInteger(at) || at < 1 || at > view.state.doc.content.size) return null
      const kind = element.dataset.formattingMark
      const whitespace = kind === 'space' || kind === 'tab'
      const resolved = view.state.doc.resolve(at)
      const dom = view.domAtPos(whitespace ? at : Math.max(resolved.start(), at - 1), 1).node
      const context = dom.nodeType === 1 ? dom as HTMLElement : dom.parentElement!
      const font = ownerWindow.getComputedStyle(context)
      let caret = view.coordsAtPos(at, 1)
      let width = 0
      if (whitespace) {
        const character = rangeRect(at, at + 1)
        if (character) { caret = character; width = character.width / scale }
      } else if (kind === 'line-break') {
        const br = view.nodeDOM(at)
        if (br instanceof ownerWindow.HTMLElement) caret = br.getBoundingClientRect()
      } else if (resolved.nodeBefore?.isText) {
        const character = rangeRect(at - 1, at)
        if (character) caret = { left: character.right, right: character.right, top: character.top, bottom: character.bottom }
      }
      if (caret.bottom <= caret.top) {
        const block = view.nodeDOM(resolved.before())
        if (!(block instanceof ownerWindow.HTMLElement)) return null
        const trailing = block.querySelector('br.ProseMirror-trailingBreak')?.getBoundingClientRect()
        if (trailing && trailing.height > 0) caret = trailing
        else {
          const box = block.getBoundingClientRect(), style = ownerWindow.getComputedStyle(block)
          const fontSize = parseFloat(style.fontSize) || 16
          const lineHeight = parseFloat(style.lineHeight) || fontSize * 1.2
          const left = parseFloat(style.paddingLeft) || 0, right = parseFloat(style.paddingRight) || 0
          const innerWidth = block.clientWidth - left - right
          const alignment = style.textAlign
          const indent = alignment === 'center' ? innerWidth / 2 : ['right', 'end'].includes(alignment) ? innerWidth : parseFloat(style.textIndent) || 0
          const x = box.left + (left + indent) * scale
          const y = box.top + (parseFloat(style.paddingTop) || 0) * scale
          caret = { left: x, right: x, top: y, bottom: y + lineHeight * scale }
        }
      }
      const rect = element.getBoundingClientRect()
      return { element, x: (caret.left - rect.left) / scale, y: (caret.top - rect.top) / scale, height: (caret.bottom - caret.top) / scale, width, fontSize: font.fontSize, fontFamily: font.fontFamily }
    })
    for (const measurement of measurements) {
      if (!measurement) continue
      const { element, x, y, height, width, fontSize, fontFamily } = measurement
      element.style.setProperty('--formatting-mark-x', `${x}px`)
      element.style.setProperty('--formatting-mark-y', `${y}px`)
      element.style.setProperty('--formatting-mark-height', `${height}px`)
      element.style.setProperty('--formatting-mark-width', `${width}px`)
      element.style.setProperty('--formatting-mark-font-size', fontSize)
      element.style.setProperty('--formatting-mark-font-family', fontFamily)
    }
  }
  const schedule = () => {
    if (!destroyed && !frame) frame = ownerWindow.requestAnimationFrame(position)
  }
  const resize = new ownerWindow.ResizeObserver(schedule)
  resize.observe(view.dom)
  const mutation = new ownerWindow.MutationObserver(schedule)
  view.dom.addEventListener('compositionend', schedule)
  view.dom.ownerDocument.fonts?.ready.then(schedule)
  view.dom.ownerDocument.fonts?.addEventListener('loadingdone', schedule)
  schedule()
  return {
    update: schedule,
    destroy() {
      destroyed = true
      ownerWindow.cancelAnimationFrame(frame)
      resize.disconnect()
      mutation.disconnect()
      view.dom.removeEventListener('compositionend', schedule)
      view.dom.ownerDocument.fonts?.removeEventListener('loadingdone', schedule)
    },
  }
}

/** Formatting marks are decorations only; historical paragraphs and hard breaks stay unchanged. */
export const FormattingMarks = Extension.create({
  name: 'documentFormattingMarks',
  addOptions() { return { renderWhenReadOnly: false, deferUpdate: (_view: EditorView): boolean => false } },
  addProseMirrorPlugins() {
    const editor = this.editor
    const renderWhenReadOnly = this.options.renderWhenReadOnly
    return [new Plugin({
      key: formattingMarksKey,
      state: {
        init: (_config, state) => formattingMarkDecorations(state.doc),
        apply: (transaction, previous) => transaction.docChanged ? formattingMarkDecorations(transaction.doc) : previous,
      },
      props: { decorations: state => editor.isEditable || renderWhenReadOnly ? formattingMarksKey.getState(state) : DecorationSet.empty },
      view: view => formattingMarkView(view, () => this.options.deferUpdate?.(view) || false),
    })]
  },
})

function numericAttribute(name: string, fallback: number, minimum = -2400, maximum = 2400) {
  return {
    default: fallback,
    parseHTML: (element: HTMLElement) => element.hasAttribute(`data-record-${name}`) ? Number(element.getAttribute(`data-record-${name}`)) : fallback,
    renderHTML: (attributes: Record<string, unknown>) => ({ [`data-record-${name}`]: Math.min(maximum, Math.max(minimum, Number(attributes[name]) || 0)) }),
  }
}

function booleanAttribute(name: string, fallback = false) {
  return {
    default: fallback,
    parseHTML: (element: HTMLElement) => element.getAttribute(`data-record-${name}`) === '1',
    renderHTML: (attributes: Record<string, unknown>) => ({ [`data-record-${name}`]: attributes[name] ? '1' : '0' }),
  }
}

function recordFieldAttribute() {
  return { default: null, parseHTML: (element: HTMLElement) => element.getAttribute('data-record-field'), renderHTML: (attributes: Record<string, unknown>) => attributes.field ? { 'data-record-field': String(attributes.field) } : {} }
}

export const RecordInfoRow = Node.create({
  name: 'recordInfoRow', group: 'block', content: 'recordInfoCell+', isolating: true,
  addAttributes() { return {
    id: { default: null, parseHTML: element => element.getAttribute('data-record-row-id'), renderHTML: attributes => attributes.id ? { 'data-record-row-id': attributes.id } : {} },
    compact: booleanAttribute('compact'),
    offsetX: numericAttribute('offsetX', 0), offsetY: numericAttribute('offsetY', 0),
  } },
  parseHTML: () => [{ tag: 'table[data-record-node="info-row"]', priority: 1000 }],
  renderHTML({ node, HTMLAttributes }) {
    return ['table', mergeAttributes(HTMLAttributes, { 'data-record-node': 'info-row', class: `record-info-row${node.attrs.compact ? ' record-info-row--compact' : ''}`, style: `margin-left:${node.attrs.compact ? 'auto' : '0'};transform:translateX(${Number(node.attrs.offsetX) || 0}px);margin-top:${Number(node.attrs.offsetY) || 0}px` }), ['tbody', {}, ['tr', {}, 0]]]
  },
})

export const RecordInfoCell = Node.create({
  name: 'recordInfoCell', content: 'inline*', isolating: true,
  addAttributes() { return {
    width: numericAttribute('width', 0, 0, 1000),
    unit: { default: 'percent', parseHTML: element => element.getAttribute('data-record-unit') === 'px' ? 'px' : 'percent', renderHTML: attributes => ({ 'data-record-unit': attributes.unit === 'px' ? 'px' : 'percent' }) },
    dotted: booleanAttribute('dotted'), nowrap: booleanAttribute('nowrap'), label: booleanAttribute('label'), field: recordFieldAttribute(),
    offsetX: numericAttribute('offsetX', 0), offsetY: numericAttribute('offsetY', 0),
  } },
  parseHTML: () => [{ tag: 'td[data-record-node="info-cell"]', priority: 1000 }],
  renderHTML({ node, HTMLAttributes }) {
    const width = Math.min(node.attrs.unit === 'px' ? 1000 : 100, Math.max(0, Number(node.attrs.width) || 0))
    return ['td', mergeAttributes(HTMLAttributes, {
      'data-record-node': 'info-cell', class: `record-info-cell${node.attrs.dotted ? ' record-info-cell--dotted' : ''}${node.attrs.label ? ' record-info-cell--label' : ''}`,
      style: `${width > 0 ? `width:${width}${node.attrs.unit === 'px' ? 'px' : '%'};` : ''}${node.attrs.nowrap ? 'white-space:nowrap;' : ''}${node.attrs.offsetX || node.attrs.offsetY ? `position:relative;left:${Number(node.attrs.offsetX) || 0}px;top:${Number(node.attrs.offsetY) || 0}px;` : ''}`,
    }), 0]
  },
  addKeyboardShortcuts() {
    return { Enter: () => this.editor.state.selection.$from.parent.type.name === 'recordInfoCell' ? this.editor.commands.setHardBreak() : false }
  },
})

export const RecordSectionTitle = Node.create({
  name: 'recordSectionTitle', group: 'block', content: 'inline*', defining: true,
  addAttributes() { return { field: recordFieldAttribute(), offsetX: numericAttribute('offsetX', 0), offsetY: numericAttribute('offsetY', 0), spaceBefore: numericAttribute('spaceBefore', 8, 0, 240) } },
  parseHTML: () => [{ tag: 'div[data-record-node="section-title"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-record-node': 'section-title', class: 'record-section-title', style: `margin-left:${Number(node.attrs.offsetX) || 0}px;margin-top:${(Number(node.attrs.spaceBefore) || 0) + (Number(node.attrs.offsetY) || 0)}px` }), 0],
})

export const RecordBody = Node.create({
  name: 'recordBody', group: 'block', content: '(paragraph | bulletList | orderedList | pageBreak)+', defining: true,
  addAttributes() { return {
    field: recordFieldAttribute(), minLines: numericAttribute('minLines', 1, 1, 100), lineSpacing: numericAttribute('lineSpacing', 26, 12, 80),
    firstIndent: numericAttribute('firstIndent', 42, 0, 160), spaceAfter: numericAttribute('spaceAfter', 0, 0, 240),
    align: { default: 'justify', parseHTML: element => element.getAttribute('data-record-align') || 'justify', renderHTML: attributes => ({ 'data-record-align': ['left', 'center', 'right', 'justify', 'thai-distributed'].includes(String(attributes.align)) ? String(attributes.align) : 'justify' }) },
  } },
  parseHTML: () => [{ tag: 'div[data-record-node="body"]' }],
  renderHTML({ node, HTMLAttributes }) {
    const line = Math.min(80, Math.max(12, Number(node.attrs.lineSpacing) || 26))
    const align = ['left', 'center', 'right', 'justify', 'thai-distributed'].includes(node.attrs.align) ? node.attrs.align : 'justify'
    return ['div', mergeAttributes(HTMLAttributes, { 'data-record-node': 'body', class: 'record-body', style: `--record-body-line:${line}px;--record-first-indent:${Math.min(160, Math.max(0, Number(node.attrs.firstIndent) || 0))}px;--record-body-align:${align === 'thai-distributed' ? 'justify' : align};--record-body-justify:inter-character;min-height:${Math.max(1, Number(node.attrs.minLines) || 1) * line}px;margin-bottom:${Number(node.attrs.spaceAfter) || 0}px` }), 0]
  },
})

export function signatureMoveTransaction(state: EditorState, position: number, x: number, y: number) {
  const node = state.doc.nodeAt(position)
  if (node?.type.name !== 'recordSignature') return null
  const offsetX = Math.round(Math.max(-2400, Math.min(2400, x)) * 100) / 100
  const offsetY = Math.round(Math.max(-2400, Math.min(2400, y)) * 100) / 100
  if (offsetX === Number(node.attrs.offsetX) && offsetY === Number(node.attrs.offsetY)) return null
  return closeHistory(state.tr).setNodeMarkup(position, undefined, { ...node.attrs, offsetX, offsetY }).setMeta('documentGestureBoundary', true)
}

const signatureImageMaxWidth = 560
const signatureImageMaxHeight = 240

export const RecordSignature = Node.create({
  name: 'recordSignature', group: 'block', content: 'block+', defining: true,
  addAttributes() { return {
    index: numericAttribute('index', 1, 1, 3), width: numericAttribute('width', 430, 80, 1000), marginTop: numericAttribute('marginTop', 16, -240, 240),
    offsetX: numericAttribute('offsetX', 0), offsetY: numericAttribute('offsetY', 0),
    align: { default: 'right', parseHTML: element => element.getAttribute('data-record-align') || 'right', renderHTML: attributes => ({ 'data-record-align': ['left', 'center', 'right'].includes(String(attributes.align)) ? String(attributes.align) : 'right' }) },
    signatureEnabled: { default: false, rendered: false },
    assetId: { default: null, rendered: false },
    src: { default: null, rendered: false },
    imageWidth: { default: null, rendered: false },
    imageHeight: { default: null, rendered: false },
    imagePlacement: { default: null, rendered: false },
  } },
  parseHTML: () => [{ tag: 'div[data-record-node="signature"]', contentElement: '.record-signature-box' }],
  renderHTML({ node, HTMLAttributes }) {
    const align = node.attrs.align === 'left' ? 'flex-start' : node.attrs.align === 'center' ? 'center' : 'flex-end'
    return ['div', mergeAttributes(HTMLAttributes, { 'data-record-node': 'signature', class: 'record-signature', style: `justify-content:${align};margin-top:${(Number(node.attrs.marginTop) || 0) + (Number(node.attrs.offsetY) || 0)}px` }), ['div', { class: 'record-signature-content', style: `width:${Number(node.attrs.width) || 430}px;transform:translateX(${Number(node.attrs.offsetX) || 0}px)` }, ['div', { class: 'record-signature-box' }, 0]]]
  },
  addNodeView() {
    return ({ node, editor, getPos, HTMLAttributes }) => {
      let currentNode = node
      const dom = document.createElement('div')
      dom.className = 'record-signature'
      dom.dataset.recordNode = 'signature'
      const box = document.createElement('div')
      box.className = 'record-signature-content'
      const contentDOM = document.createElement('div')
      contentDOM.className = 'record-signature-box'
      const imageFrame = document.createElement('div')
      imageFrame.className = 'record-signature-image-frame'
      imageFrame.contentEditable = 'false'
      const imageSpace = document.createElement('div')
      imageSpace.contentEditable = 'false'
      imageSpace.setAttribute('aria-hidden', 'true')
      const image = document.createElement('img')
      image.className = 'record-signature-image'
      image.contentEditable = 'false'
      image.draggable = false
      image.alt = 'ลายเซ็น'
      const resizeHandle = document.createElement('button')
      resizeHandle.type = 'button'
      resizeHandle.className = 'record-signature-resize-handle'
      resizeHandle.dataset.printHidden = 'true'
      resizeHandle.title = 'ลากมุมเพื่อย่อหรือขยาย · ใช้ปุ่มลูกศรเพื่อปรับขนาด'
      imageFrame.append(image, resizeHandle)
      const handle = document.createElement('button')
      handle.type = 'button'
      handle.className = 'record-signature-move-handle'
      handle.dataset.printHidden = 'true'
      handle.contentEditable = 'false'
      handle.textContent = '✥ ย้าย'
      let dragging = false
      let offsetX = 0, offsetY = 0, originalY = 0, scale = 1
      let interaction: { stop: () => void } | null = null
      let resize: { pointerId: number; clientX: number; clientY: number; zoom: number; width: number; height: number } | null = null
      let imageMove: { pointerId: number; clientX: number; clientY: number; dx: number; dy: number; left: number; top: number; width: number; height: number; canvas: HTMLElement } | null = null
      box.append(handle, contentDOM)
      dom.append(box)
      const renderImageSize = (width: number, height: number) => {
        image.width = width
        image.height = height
        imageFrame.style.width = `${width}px`
        imageFrame.style.setProperty('--signature-image-width', `${width}px`)
        imageFrame.style.setProperty('--signature-image-height', `${height}px`)
        image.style.aspectRatio = `${width} / ${height}`
      }
      const restoreImageSize = () => renderImageSize(Number(currentNode.attrs.imageWidth) || 144, Number(currentNode.attrs.imageHeight) || 44)
      const stopResize = () => {
        if (!resize) return
        const { pointerId } = resize
        resize = null
        imageFrame.classList.remove('is-resizing')
        if (resizeHandle.hasPointerCapture(pointerId)) resizeHandle.releasePointerCapture(pointerId)
        restoreImageSize()
      }
      const stopImageMove = () => {
        if (!imageMove) return
        const { pointerId } = imageMove
        imageMove = null
        imageFrame.style.transform = ''
        dom.classList.remove('is-moving-image')
        imageFrame.classList.remove('is-moving')
        if (image.hasPointerCapture(pointerId)) image.releasePointerCapture(pointerId)
      }
      const placeImage = (placement: SignatureImagePlacement | null) => {
        if (!placement) {
          imageSpace.remove()
          if (imageFrame.parentElement !== box) box.insertBefore(imageFrame, contentDOM)
          return
        }
        imageSpace.style.height = `${placement.space}px`
        if (imageSpace.parentElement !== box) box.insertBefore(imageSpace, contentDOM)
        imageFrame.style.setProperty('--signature-image-page', String(placement.page - 1))
        imageFrame.style.setProperty('--signature-image-x', `${placement.x}px`)
        imageFrame.style.setProperty('--signature-image-y', `${placement.y}px`)
        const attach = () => {
          // Node views can be initialized before their editor is mounted on the canvas.
          if (currentNode.attrs.imagePlacement !== placement || !currentNode.attrs.signatureEnabled) return
          const layer = dom.closest('[data-document-canvas]')?.querySelector('[data-signature-layer]')
          if (layer && imageFrame.parentElement !== layer) layer.append(imageFrame)
        }
        attach()
        if (!imageFrame.closest('[data-signature-layer]')) queueMicrotask(attach)
      }
      const update = (next: ProseMirrorNode) => {
        if (next.type.name !== 'recordSignature') return false
        if (imageMove && (next.attrs.src !== currentNode.attrs.src || !next.attrs.signatureEnabled || next.attrs.imagePlacement !== currentNode.attrs.imagePlacement)) stopImageMove()
        if (resize && (next.attrs.src !== currentNode.attrs.src || !next.attrs.signatureEnabled ||
          next.attrs.imageWidth !== currentNode.attrs.imageWidth || next.attrs.imageHeight !== currentNode.attrs.imageHeight)) stopResize()
        currentNode = next
        for (const [attribute, value] of Object.entries(HTMLAttributes)) {
          if (attribute !== 'class' && attribute !== 'style' && value !== null && value !== undefined) dom.setAttribute(attribute, String(value))
        }
        dom.dataset.recordIndex = String(next.attrs.index)
        dom.dataset.recordAlign = String(next.attrs.align)
        dom.dataset.recordOffsetX = String(next.attrs.offsetX)
        dom.dataset.recordOffsetY = String(next.attrs.offsetY)
        dom.style.justifyContent = next.attrs.align === 'left' ? 'flex-start' : next.attrs.align === 'center' ? 'center' : 'flex-end'
        if (!dragging) dom.style.marginTop = `${(Number(next.attrs.marginTop) || 0) + (Number(next.attrs.offsetY) || 0)}px`
        box.style.width = `${Number(next.attrs.width) || 430}px`
        if (!dragging) box.style.transform = `translateX(${Number(next.attrs.offsetX) || 0}px)`
        if (next.attrs.signatureEnabled && next.attrs.src) {
          if (!resize) restoreImageSize()
          if (image.getAttribute('src') !== next.attrs.src) image.src = next.attrs.src
          imageFrame.dataset.signatureIndex = String(next.attrs.index)
          placeImage(next.attrs.imagePlacement)
        } else {
          imageSpace.remove()
          imageFrame.remove()
          image.removeAttribute('src')
        }
        resizeHandle.setAttribute('aria-label', `ย่อหรือขยายรูปลายเซ็นที่ ${next.attrs.index}`)
        handle.title = `ลากเพื่อย้ายลายเซ็นที่ ${next.attrs.index} · ลูกศรขยับ 1 px · Shift 10 px`
        handle.setAttribute('aria-label', `ลากเพื่อย้ายลายเซ็นที่ ${next.attrs.index}`)
        return true
      }
      update(node)
      const commitImage = (attrs: { imageWidth?: number; imageHeight?: number; imagePlacement?: SignatureImagePlacement }) => {
        const position = getPos()
        if (!editor.isEditable || editor.view.composing || typeof position !== 'number') return
        editor.view.dispatch(closeHistory(editor.state.tr)
          .setNodeMarkup(position, undefined, { ...currentNode.attrs, ...attrs })
          .setMeta('documentGestureBoundary', true))
        editor.view.dispatch(closeHistory(editor.state.tr).setMeta('addToHistory', false))
      }
      image.title = 'ลากรูปเพื่อวางหน้าข้อความ'
      image.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || resize || !editor.isEditable || editor.view.composing) return
        const canvas = dom.closest<HTMLElement>('[data-document-canvas]')
        if (!canvas) return
        const rect = imageFrame.getBoundingClientRect()
        const page = canvas.getBoundingClientRect()
        const scale = page.width / Number(canvas.dataset.pageWidth)
        if (!scale) return
        event.preventDefault()
        imageMove = {
          pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY,
          dx: event.clientX - rect.left, dy: event.clientY - rect.top,
          left: (rect.left - page.left) / scale, top: (rect.top - page.top) / scale,
          width: rect.width / scale, height: rect.height / scale, canvas,
        }
        image.setPointerCapture(event.pointerId)
        dom.classList.add('is-moving-image')
        imageFrame.classList.add('is-moving')
      })
      const imagePositionAt = (event: PointerEvent, start: NonNullable<typeof imageMove>) => {
        const { canvas, width, height } = start
        const bounds = canvas.getBoundingClientRect()
        const pageWidth = Number(canvas.dataset.pageWidth)
        const pageHeight = Number(canvas.dataset.pageHeight)
        const stride = pageHeight + Number(canvas.dataset.pageGap)
        const scale = bounds.width / pageWidth
        const maxPage = Math.min(1000, Math.max(1, canvas.querySelectorAll('.document-page').length))
        const top = (event.clientY - start.dy - bounds.top) / scale
        const page = Math.max(1, Math.min(maxPage, Math.floor(top / stride) + 1))
        const x = Math.max(0, Math.min(pageWidth - width, (event.clientX - start.dx - bounds.left) / scale))
        const y = Math.max(0, Math.min(pageHeight - height, top - (page - 1) * stride))
        return { page, x, y, top: y + (page - 1) * stride }
      }
      image.addEventListener('pointermove', event => {
        if (imageMove?.pointerId !== event.pointerId) return
        const { x, top } = imagePositionAt(event, imageMove)
        imageFrame.style.transform = `translate(${x - imageMove.left}px,${top - imageMove.top}px)`
      })
      image.addEventListener('pointerup', event => {
        if (imageMove?.pointerId !== event.pointerId) return
        const { page, x, y, top } = imagePositionAt(event, imageMove)
        const moved = Math.hypot(event.clientX - imageMove.clientX, event.clientY - imageMove.clientY) >= 2
          && Math.hypot(x - imageMove.left, top - imageMove.top) >= 1
        const previous = currentNode.attrs.imagePlacement as SignatureImagePlacement | null
        const space = previous?.space ?? imageMove.height + 2
        const size = previous ? {} : { imageWidth: Math.max(1, Math.round(imageMove.width)), imageHeight: Math.max(1, Math.round(imageMove.height)) }
        stopImageMove()
        if (moved) commitImage({ ...size, imagePlacement: { page, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, space: Math.min(242, space) } })
      })
      image.addEventListener('pointercancel', stopImageMove)
      image.addEventListener('lostpointercapture', stopImageMove)
      const cancelImageMove = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && imageMove) { event.preventDefault(); stopImageMove() }
      }
      window.addEventListener('keydown', cancelImageMove)
      window.addEventListener('blur', stopImageMove)
      const dimensionsAtScale = (width: number, height: number, factor: number) => {
        const padding = getComputedStyle(box)
        const available = currentNode.attrs.imagePlacement ? signatureImageMaxWidth : box.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight)
        const maximum = Math.min(Math.floor(available) / width, signatureImageMaxWidth / width, signatureImageMaxHeight / height)
        const minimum = Math.min(1, maximum, 24 / Math.max(width, height))
        const ratio = Math.max(minimum, Math.min(maximum, factor))
        return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) }
      }
      const commitImageSize = (width: number, height: number) => {
        if (width === Number(image.getAttribute('width')) && height === Number(image.getAttribute('height'))) return
        commitImage({ imageWidth: width, imageHeight: height })
      }
      // offsetWidth rounds A4 widths to whole pixels, which drifts at fractional zoom.
      const signatureZoom = () => {
        const canvas = dom.closest<HTMLElement>('[data-document-canvas]')
        const width = Number(canvas?.dataset.pageWidth)
        return canvas && width > 0 ? canvas.getBoundingClientRect().width / width : 1
      }
      resizeHandle.addEventListener('pointerdown', event => {
        if (resize || !event.isPrimary || event.button !== 0 || !editor.isEditable || editor.view.composing) return
        const bounds = image.getBoundingClientRect()
        const zoom = signatureZoom()
        if (!bounds.width || !bounds.height || !zoom) return
        event.preventDefault()
        resize = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY, zoom, width: bounds.width / zoom, height: bounds.height / zoom }
        resizeHandle.focus({ preventScroll: true })
        resizeHandle.setPointerCapture(event.pointerId)
        imageFrame.classList.add('is-resizing')
      })
      const sizeAtPointer = (event: PointerEvent, start: NonNullable<typeof resize>) => {
        // In-flow images grow from their center; floating images grow from the corner opposite the handle.
        const edgeWidth = currentNode.attrs.imagePlacement ? start.width : start.width / 2
        const dx = (event.clientX - start.clientX) / start.zoom
        const dy = (event.clientY - start.clientY) / start.zoom
        const factor = 1 + (dx * edgeWidth + dy * start.height) / (edgeWidth ** 2 + start.height ** 2)
        return dimensionsAtScale(start.width, start.height, factor)
      }
      resizeHandle.addEventListener('pointermove', event => {
        if (resize?.pointerId !== event.pointerId) return
        const size = sizeAtPointer(event, resize)
        renderImageSize(size.width, size.height)
      })
      resizeHandle.addEventListener('pointerup', event => {
        if (resize?.pointerId !== event.pointerId) return
        const moved = event.clientX !== resize.clientX || event.clientY !== resize.clientY
        const size = sizeAtPointer(event, resize)
        stopResize()
        if (moved) commitImageSize(size.width, size.height)
      })
      for (const eventName of ['pointercancel', 'lostpointercapture'] as const) {
        resizeHandle.addEventListener(eventName, event => {
          if (resize?.pointerId === event.pointerId) stopResize()
        })
      }
      resizeHandle.addEventListener('blur', stopResize)
      resizeHandle.addEventListener('keydown', event => {
        if (event.key === 'Escape' && resize) {
          event.preventDefault()
          stopResize()
          return
        }
        if (event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey) && !resize) {
          event.preventDefault()
          if (event.shiftKey) editor.commands.redo()
          else editor.commands.undo()
          return
        }
        const directions: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }
        const direction = directions[event.key]
        if (!direction || resize || !editor.isEditable) return
        const width = image.offsetWidth
        const height = image.offsetHeight
        if (!width || !height) return
        event.preventDefault()
        const size = dimensionsAtScale(width, height, 1 + direction * (event.shiftKey ? 10 : 2) / Math.max(width, height))
        commitImageSize(size.width, size.height)
      })
      handle.addEventListener('pointerdown', event => {
        event.preventDefault()
        const position = getPos()
        if (typeof position === 'number' && editor.isEditable) {
          editor.commands.setNodeSelection(position)
          handle.focus({ preventScroll: true })
        }
      })
      const commit = (x: number, y: number) => {
        const position = getPos()
        if (!editor.isEditable || typeof position !== 'number' || editor.view.composing) return
        const transaction = signatureMoveTransaction(editor.state, position, x, y)
        if (transaction) {
          editor.view.dispatch(transaction)
          editor.view.dispatch(closeHistory(editor.state.tr).setMeta('addToHistory', false))
        }
      }
      const finish = (save: boolean) => {
        if (!dragging) return
        dragging = false
        interaction = null
        dom.classList.remove('is-dragging')
        box.style.willChange = ''
        if (save) commit(offsetX, offsetY)
        update(currentNode)
      }
      handle.addEventListener('keydown', event => {
        if (event.key === 'Escape' && dragging) {
          event.preventDefault()
          const active = interaction
          finish(false)
          active?.stop()
          return
        }
        if (event.ctrlKey || event.metaKey) {
          if (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y') {
            event.preventDefault()
            if (event.shiftKey || event.key.toLowerCase() === 'y') editor.commands.redo()
            else editor.commands.undo()
          }
          return
        }
        const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
        const move = moves[event.key]
        if (move && !dragging && editor.isEditable) {
          event.preventDefault()
          const step = event.shiftKey ? 10 : event.altKey ? 0.25 : 1
          commit((Number(currentNode.attrs.offsetX) || 0) + move[0] * step, (Number(currentNode.attrs.offsetY) || 0) + move[1] * step)
        }
      })
      handle.addEventListener('pointercancel', () => {
        const active = interaction
        finish(false)
        active?.stop()
      })
      const draggable = interact(handle).draggable({ listeners: {
        start(event) {
          if (!editor.isEditable || editor.view.composing) { event.interaction.stop(); return }
          offsetX = Number(currentNode.attrs.offsetX) || 0
          offsetY = Number(currentNode.attrs.offsetY) || 0
          originalY = offsetY
          scale = signatureZoom() || 1
          dragging = true
          interaction = event.interaction
          dom.classList.add('is-dragging')
          box.style.willChange = 'transform'
        },
        move(event) {
          if (!dragging) return
          offsetX = Math.max(-2400, Math.min(2400, offsetX + event.dx / scale))
          offsetY = Math.max(-2400, Math.min(2400, offsetY + event.dy / scale))
          box.style.transform = `translate(${offsetX}px,${offsetY - originalY}px)`
        },
        end: () => finish(true),
      } })
      return {
        dom, contentDOM, update,
        selectNode: () => dom.classList.add('ProseMirror-selectednode'),
        deselectNode: () => dom.classList.remove('ProseMirror-selectednode'),
        stopEvent: event => event.target instanceof Element && (imageFrame.contains(event.target) || handle.contains(event.target)),
        ignoreMutation: mutation => mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
        destroy: () => {
          stopResize()
          stopImageMove()
          window.removeEventListener('keydown', cancelImageMove)
          window.removeEventListener('blur', stopImageMove)
          imageFrame.remove()
          finish(false)
          draggable.unset()
        },
      }
    }
  },
})

export const RecordGroup = Node.create({
  name: 'recordGroup', group: 'block', content: 'block+', defining: true,
  addAttributes() { return { spaceBefore: numericAttribute('spaceBefore', 0, 0, 240), offsetX: numericAttribute('offsetX', 0), offsetY: numericAttribute('offsetY', 0), borderTop: booleanAttribute('borderTop') } },
  parseHTML: () => [{ tag: 'div[data-record-node="group"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-record-node': 'group', class: `record-group${node.attrs.borderTop ? ' record-group--border' : ''}`, style: `margin-top:${(Number(node.attrs.spaceBefore) || 0) + (Number(node.attrs.offsetY) || 0)}px;transform:translateX(${Number(node.attrs.offsetX) || 0}px)` }), 0],
})

export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-page-break]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-page-break': '', class: 'document-manual-page-break', 'aria-label': 'ตัวแบ่งหน้า' })],
  addCommands() { return { insertPageBreak: () => ({ commands }) => commands.insertContent([{ type: 'pageBreak' }, { type: 'paragraph' }]) } },
  addKeyboardShortcuts() { return { 'Mod-Enter': () => this.editor.commands.insertPageBreak() } },
})

export const RecordTemplate = Extension.create({
  name: 'recordTemplate',
  addExtensions: () => [PageBreak, RecordInfoRow, RecordInfoCell, RecordSectionTitle, RecordBody, RecordSignature, RecordGroup],
})

export type FlowReservation = { id: string; position: number; nodeSize: number; side: 'left' | 'right'; width: number; height: number; offset: number; wrap: DocumentObject['wrap']; afterText?: boolean }

export function objectFlowAfterText(object: Pick<DocumentObject, 'id' | 'type' | 'anchor'>, paragraph: ProseMirrorNode | null, isRecordTemplate: boolean): boolean {
  return isRecordTemplate && object.type === 'image' && object.id.startsWith('record-image-')
    && object.anchor.kind === 'paragraph' && paragraph?.attrs.id === object.anchor.id && paragraph.attrs.role === 'recordTitle'
}
export const objectFlowKey = new PluginKey<DecorationSet>('documentObjectFlow')

export const ObjectTextFlow = Extension.create({
  name: 'documentObjectFlow',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: objectFlowKey,
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, previous, _oldState, state) {
          const reservations = transaction.getMeta(objectFlowKey) as FlowReservation[] | undefined
          if (!reservations) return previous.map(transaction.mapping, transaction.doc)
          const grouped = new Map<number, FlowReservation[]>()
          for (const reservation of reservations) grouped.set(reservation.position, [...(grouped.get(reservation.position) || []), reservation])
          return DecorationSet.create(state.doc, [...grouped.entries()].map(([position, items]) => {
            let left = 0, right = 0, top = 0, bottom = 0
            for (const item of items) {
              if (item.afterText) bottom = Math.max(bottom, item.height + item.offset)
              else if (item.wrap === 'top-bottom') top = Math.max(top, item.height + item.offset)
              else if (item.side === 'left') left = Math.max(left, item.width)
              else right = Math.max(right, item.width)
            }
            return Decoration.node(position, position + items[0].nodeSize, {
              class: 'document-wrapped-paragraph',
              'data-wrap-objects': items.map(item => item.id).join(' '),
              style: `box-sizing:border-box;padding-left:${left}px;padding-right:${right}px;padding-top:${top}px;padding-bottom:${bottom}px`,
            })
          }))
        },
      },
      props: { decorations: state => objectFlowKey.getState(state) },
    })]
  },
})

export function hasDocumentContent(content: JSONContent | undefined): JSONContent {
  return content?.type === 'doc' ? content : { type: 'doc', content: [{ type: 'paragraph' }] }
}
