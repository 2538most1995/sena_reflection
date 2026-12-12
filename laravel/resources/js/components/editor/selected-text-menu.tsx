import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Bold, Palette, Trash2, Type } from 'lucide-react'
import { NativeSelect } from '@/components/ui/native-select'
import { documentFontSizes } from '@/lib/document-model'
import type { SelectedTextMenuRequest } from './document-native-selection'

type TextCommand =
  | { type: 'bold' | 'delete' }
  | { type: 'color' | 'size'; value: string }

export function SelectedTextMenu({ request, defaultFontSize, onClose }: {
  request: SelectedTextMenuRequest
  defaultFontSize: number
  onClose: () => void
}) {
  const menu = useRef<HTMLDivElement>(null)
  const { editor, doc, selection, x, y } = request
  const attributes = editor.getAttributes('textStyle')
  const size = Number.parseFloat(attributes.fontSize) || defaultFontSize
  const sizes = [...new Set([...documentFontSizes, size])].sort((a, b) => a - b)
  const color = /^#[0-9a-f]{6}$/i.test(attributes.color || '') ? attributes.color : '#0f172a'
  const bold = editor.isActive('bold')

  useLayoutEffect(() => {
    const element = menu.current
    if (!element) return
    const bounds = element.getBoundingClientRect()
    const inset = 8
    element.style.left = `${Math.max(inset, Math.min(x, window.innerWidth - bounds.width - inset))}px`
    element.style.top = `${Math.max(inset, Math.min(y, window.innerHeight - bounds.height - inset))}px`
    element.querySelector('button')?.focus({ preventScroll: true })
  }, [request, x, y])

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) onClose()
    }
    const scroll = (event: Event) => {
      if (!(event.target instanceof Node) || !menu.current?.contains(event.target)) onClose()
    }
    const changed = () => { if (editor.state.doc !== doc) onClose() }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', onClose)
    editor.on('transaction', changed)
    editor.on('destroy', onClose)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', onClose)
      editor.off('transaction', changed)
      editor.off('destroy', onClose)
    }
  }, [editor, doc, onClose])

  const apply = (command: TextCommand) => {
    onClose()
    if (editor.isDestroyed || !editor.isEditable || editor.view.composing || editor.state.doc !== doc) return
    const chain = editor.chain().setTextSelection({ from: selection.anchor, to: selection.head })
    switch (command.type) {
      case 'bold': chain.toggleBold().run(); break
      case 'color': chain.setColor(command.value).run(); break
      case 'size': chain.setFontSize(`${command.value}pt`).run(); break
      case 'delete': chain.deleteSelection().run(); break
    }
    editor.view.focus()
  }

  return createPortal(
    <div ref={menu} role="dialog" aria-label="จัดรูปแบบข้อความที่เลือก" className="de-text-menu" data-print-hidden onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        if (!editor.isDestroyed) editor.view.focus()
      }
    }}>
      <button type="button" aria-pressed={bold} onClick={() => apply({ type: 'bold' })}><Bold size={16} aria-hidden="true" />ตัวหนา</button>
      <label>
        <Palette size={16} aria-hidden="true" />
        <span>สีตัวอักษร</span>
        <input type="color" aria-label="สีตัวอักษร" value={color} onChange={event => apply({ type: 'color', value: event.target.value })} />
      </label>
      <label>
        <Type size={16} aria-hidden="true" />
        <span>ขนาดตัวอักษร</span>
        <NativeSelect aria-label="ขนาดตัวอักษร" value={String(size)} onChange={event => apply({ type: 'size', value: event.target.value })}>
          {sizes.map(value => <option key={value} value={value}>{value} pt</option>)}
        </NativeSelect>
      </label>
      <button type="button" className="de-text-menu-delete" onClick={() => apply({ type: 'delete' })}><Trash2 size={16} aria-hidden="true" />ลบข้อความที่เลือก</button>
    </div>,
    document.body,
  )
}
