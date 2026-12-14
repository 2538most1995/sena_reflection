import type { JSONContent } from '@tiptap/core'
import {
  AlignmentType, BorderStyle, Document as DocxDocument, ExternalHyperlink, Footer, Header,
  HeadingLevel, HorizontalPositionRelativeFrom, ImageRun, LeaderType, LevelFormat, LineRuleType,
  Packer, PageBreak, PageNumber, Paragraph, SectionType, ShadingType, Tab, TabStopType, Table, TableCell, TableRow,
  TableLayoutType, TextRun, TextWrappingSide, TextWrappingType, UnderlineType, VerticalPositionRelativeFrom, WidthType,
} from 'docx'
import type { ICropOptions, IFloating, IImageOptions, ILevelsOptions, IParagraphOptions, IRunOptions, ISectionOptions, ParagraphChild, TabStopDefinition } from 'docx'
import { ShapeRun } from 'docx/shapes'
import { MM_TO_PX, pageDimensions } from './document-model'
import type { DocumentObject, WebDocument } from './document-model'
import { canvasPageDimensions } from './document-layout'
import { findSignature, signers, type SignatureImagePlacement } from './document-signatures'

type Block = Paragraph | Table
type LoadedImage = { data: Uint8Array; type: 'png' | 'jpg' | 'gif'; width?: number; height?: number }
export type DocxExportOptions = {
  /** Injectable transport for tests; production permits only authenticated same-origin assets. */
  fetch?: typeof fetch
  baseUrl?: string
  convertWebp?: (blob: Blob) => Promise<Uint8Array>
}
type Context = {
  model: WebDocument
  options: DocxExportOptions
  warnings: Set<string>
  numbering: { reference: string; levels: ILevelsOptions[] }[]
  images: Map<string, Promise<LoadedImage>>
  objectsByParagraph: Map<string, DocumentObject[]>
  objectsByPage: Map<number, DocumentObject[]>
  signaturesByPage: Map<number, NonNullable<JSONContent['attrs']>[]>
  placedObjects: Set<string>
  pagination: { explicitPage: number; pageHasAnchor: boolean }
  recordTemplate: boolean
  recordBody?: boolean
  paragraphDefaults?: IParagraphOptions
  runDefaults?: IRunOptions
  availableWidth?: number
}
type ListContext = { reference: string; level: number; first: boolean }

// Normal inherits the document defaults. docx omits pageBreakBefore for false,
// so no style should enable it. Explicit PageBreak runs remain independent.
const wordPagination = { keepNext: false, keepLines: false, pageBreakBefore: false, widowControl: true } as const

function wordParagraph(options: IParagraphOptions = {}): Paragraph {
  return new Paragraph({ ...options, ...wordPagination })
}

const mmToTwips = (value: number) => Math.round(value * 1440 / 25.4)
const mmToEmu = (value: number) => Math.round(value * 36000)
const numberValue = (value: unknown, fallback = 0) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback
const attrsOf = (node: JSONContent) => node.attrs || {}
const childrenOf = (node: JSONContent) => node.content || []
const pxToTwips = (value: number) => Math.round(value * 15)
const recordNodeTypes = new Set(['recordInfoRow', 'recordInfoCell', 'recordSectionTitle', 'recordBody', 'recordSignature', 'recordGroup'])
const recordFont = 'TH Sarabun New'
// Tag both the default and complex-script language for Word.
const thaiLanguage = { value: 'th-TH', bidirectional: 'th-TH' }
const dottedUnderline = { type: UnderlineType.DOTTED } as const
const dottedBorder = { style: BorderStyle.DOTTED, size: 4, color: '000000', space: 0 } as const
function recordRun(context: Pick<Context, 'model'>, extraPt = 0): IRunOptions {
  const size = Math.round((numberValue(context.model.pageSettings.fontSize, 16) + extraPt) * 2)
  return { font: recordFont, size, sizeComplexScript: size, color: '000000' }
}

const paragraphAlignments: Record<string, IParagraphOptions['alignment']> = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED, 'thai-distributed': AlignmentType.THAI_DISTRIBUTE }

function hexColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (/^#[\da-f]{6}$/i.test(trimmed)) return trimmed.slice(1).toUpperCase()
  if (/^#[\da-f]{3}$/i.test(trimmed)) return trimmed.slice(1).split('').map(letter => letter + letter).join('').toUpperCase()
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(trimmed)
  if (rgb) return rgb.slice(1, 4).map(part => Math.min(255, Number(part)).toString(16).padStart(2, '0')).join('').toUpperCase()
  return undefined
}

function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text || ''
  if (node.type === 'hardBreak') return '\n'
  return childrenOf(node).map(textOf).join(['doc', 'table', 'tableRowGroup', 'tableRow', 'bulletList', 'orderedList', 'listItem', 'recordInfoRow', 'recordBody', 'recordSignature', 'recordGroup'].includes(node.type || '') ? '\n' : '')
}

function isRecordTemplate(node: JSONContent): boolean {
  return recordNodeTypes.has(node.type || '') || attrsOf(node).role === 'recordTitle' || childrenOf(node).some(isRecordTemplate)
}

function recordOffsetWarning(node: JSONContent, context: Context) {
  const attrs = attrsOf(node)
  if (numberValue(attrs.offsetX) || numberValue(attrs.offsetY)) context.warnings.add('ตำแหน่งเลื่อนเฉพาะส่วนของแม่แบบไม่ถูกแปลงเป็นตำแหน่งลอยใน DOCX โดยยังคงเนื้อหาครบ; ใช้ PDF เมื่อต้องการคงตำแหน่งเดิม')
}

function contentWidth(context: Context): number {
  if (context.availableWidth) return context.availableWidth
  const settings = context.model.pageSettings
  return mmToTwips(pageDimensions(settings).width - settings.margins.left - settings.margins.right)
}

function recordSpacer(height = 0, borderTop = false): Paragraph {
  return wordParagraph({
    children: [], run: { size: 2, sizeComplexScript: 2 },
    spacing: { before: 0, after: 0, line: Math.max(1, pxToTwips(height)), lineRule: LineRuleType.EXACT },
    border: borderTop ? { top: { color: '000000', style: BorderStyle.SINGLE, size: 4, space: 0 } } : undefined,
  })
}

function tableRows(node: JSONContent): JSONContent[] {
  return childrenOf(node).flatMap(child => child.type === 'tableRowGroup' ? tableRows(child) : child.type === 'tableRow' ? [child] : [])
}

function headerCellContent(nodes: JSONContent[]): JSONContent[] {
  return nodes.map(node => node.type === 'text'
    ? { ...node, marks: node.marks?.some(mark => mark.type === 'bold') ? node.marks : [...node.marks || [], { type: 'bold' }] }
    : { ...node, content: headerCellContent(childrenOf(node)) })
}

function runOptions(node: JSONContent): IRunOptions {
  const options: IRunOptions = { text: node.text || '', language: thaiLanguage }
  const result = { ...options }
  for (const mark of node.marks || []) {
    const attrs = mark.attrs || {}
    if (mark.type === 'bold') { result.bold = true; result.boldComplexScript = true }
    if (mark.type === 'italic') { result.italics = true; result.italicsComplexScript = true }
    if (mark.type === 'underline') result.underline = { type: UnderlineType.SINGLE }
    if (mark.type === 'strike') result.strike = true
    if (mark.type === 'superscript') result.superScript = true
    if (mark.type === 'subscript') result.subScript = true
    if (mark.type === 'code') result.font = 'Courier New'
    if (mark.type === 'textStyle') {
      if (typeof attrs.fontFamily === 'string' && attrs.fontFamily) result.font = attrs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '')
      if (result.font === 'THSarabunNew') result.font = recordFont
      if (attrs.fontSize) {
        const size = parseFloat(String(attrs.fontSize)) * (String(attrs.fontSize).endsWith('px') ? 0.75 : 1)
        if (Number.isFinite(size) && size > 0) { result.size = Math.round(size * 2); result.sizeComplexScript = Math.round(size * 2) }
      }
      if (hexColor(attrs.color)) result.color = hexColor(attrs.color)
      if (hexColor(attrs.backgroundColor)) result.shading = { type: ShadingType.CLEAR, fill: hexColor(attrs.backgroundColor) }
    }
    if (mark.type === 'highlight') result.shading = { type: ShadingType.CLEAR, fill: hexColor(attrs.color) || 'FFFF00' }
  }
  return result
}

/** Asset URLs must stay on this app; never send the user's session to a remote host. */
export function resolveDocumentAssetUrl(source: string, baseUrl: string): string {
  const base = new URL(baseUrl)
  const url = new URL(source, base)
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== base.origin || url.username || url.password) {
    throw new Error('ส่งออกรูปได้เฉพาะไฟล์ภาพที่อัปโหลดในระบบนี้')
  }
  return url.href
}

async function webpToPng(blob: Blob): Promise<Uint8Array> {
  if (typeof document === 'undefined') throw new Error('ต้องเปิดในเบราว์เซอร์เพื่อแปลงภาพ WebP เป็น PNG')
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('เบราว์เซอร์นี้แปลงภาพ WebP ไม่ได้')
    context.drawImage(bitmap, 0, 0)
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('แปลงภาพ WebP ไม่สำเร็จ')), 'image/png'))
    return new Uint8Array(await png.arrayBuffer())
  } finally { bitmap.close() }
}

function imageDimensions(data: Uint8Array, type: 'png' | 'jpg'): { width?: number; height?: number } {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  if (type === 'png' && data.length >= 24) return { width: view.getUint32(16), height: view.getUint32(20) }
  if (type === 'jpg') {
    let offset = 2
    while (offset + 4 < data.length) {
      if (data[offset] !== 0xff) break
      const marker = data[offset + 1]
      if (marker === 0xd9 || marker === 0xda) break
      if (marker === 0xd8 || marker === 0x01 || marker >= 0xd0 && marker <= 0xd7) { offset += 2; continue }
      const length = view.getUint16(offset + 2)
      if (length < 2 || offset + 2 + length > data.length) break
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 7) return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) }
      offset += length + 2
    }
  }
  return {}
}

async function loadImage(source: string, context: Pick<Context, 'options' | 'images'>): Promise<LoadedImage> {
  const base = context.options.baseUrl || (typeof window !== 'undefined' ? window.location.href : '')
  if (!base) throw new Error('ไม่พบ URL ของระบบสำหรับโหลดภาพ')
  const url = resolveDocumentAssetUrl(source, base)
  let pending = context.images.get(url)
  if (!pending) {
    pending = (async () => {
      const response = await (context.options.fetch || fetch)(url, { credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(15000) })
      if (!response.ok) throw new Error(`โหลดภาพสำหรับ DOCX ไม่สำเร็จ (${response.status})`)
      const declaredLength = Number(response.headers.get('content-length') || 0)
      if (declaredLength > 15 * 1024 * 1024) throw new Error('ไฟล์ภาพใหญ่เกิน 15 MB')
      const blob = await response.blob()
      if (blob.size > 15 * 1024 * 1024) throw new Error('ไฟล์ภาพใหญ่เกิน 15 MB')
      const data = new Uint8Array(await blob.arrayBuffer())
      const png = data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47
      const jpg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
      const webp = new TextDecoder().decode(data.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(data.slice(8, 12)) === 'WEBP'
      if (png) return { data, type: 'png' as const, ...imageDimensions(data, 'png') }
      if (jpg) return { data, type: 'jpg' as const, ...imageDimensions(data, 'jpg') }
      if (data.length >= 10 && new TextDecoder().decode(data.slice(0, 6)).match(/^GIF8[79]a$/)) {
        const view = new DataView(data.buffer)
        return { data, type: 'gif' as const, width: view.getUint16(6, true), height: view.getUint16(8, true) }
      }
      if (webp) {
        const converted = await (context.options.convertWebp || webpToPng)(blob)
        return { data: converted, type: 'png' as const, ...imageDimensions(converted, 'png') }
      }
      throw new Error('ชนิดภาพไม่รองรับ DOCX (รองรับ JPG, PNG, GIF และ WebP)')
    })()
    context.images.set(url, pending)
  }
  return pending
}

async function imageRun(source: string, width: number, height: number, context: Context, properties: { rotation?: number; floating?: IFloating; alt?: string; cover?: boolean; outline?: IImageOptions['outline'] } = {}): Promise<ImageRun> {
  const loaded = await loadImage(source, context)
  const intrinsicWidth = loaded.width || context.model.assets.find(asset => asset.url === source)?.width || width
  const intrinsicHeight = loaded.height || context.model.assets.find(asset => asset.url === source)?.height || height
  let crop: ICropOptions | undefined
  if (properties.cover) {
    const sourceRatio = intrinsicWidth / intrinsicHeight
    const frameRatio = width / height
    crop = sourceRatio > frameRatio
      ? { left: (1 - frameRatio / sourceRatio) * 50, right: (1 - frameRatio / sourceRatio) * 50 }
      : { top: (1 - sourceRatio / frameRatio) * 50, bottom: (1 - sourceRatio / frameRatio) * 50 }
  }
  return new ImageRun({
    data: loaded.data, type: loaded.type,
    transformation: { width: Math.max(1, width), height: Math.max(1, height), rotation: properties.rotation || 0 },
    floating: properties.floating,
    outline: properties.outline, crop,
    altText: { name: properties.alt || 'ภาพประกอบ', description: properties.alt || 'ภาพประกอบเอกสาร', title: properties.alt || 'ภาพประกอบ' },
  })
}

async function floatingSignature(attrs: NonNullable<JSONContent['attrs']>, context: Context) {
  const placement = attrs.imagePlacement as SignatureImagePlacement
  const width = numberValue(attrs.imageWidth, 144)
  const height = numberValue(attrs.imageHeight, 44)
  const page = canvasPageDimensions(context.model.pageSettings)
  return imageRun(attrs.src, width, height, context, {
    alt: 'ลายเซ็น',
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: Math.round(9525 * Math.min(placement.x, page.width - width)) },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: Math.round(9525 * Math.min(placement.y, page.height - height)) },
      allowOverlap: true, behindDocument: false, lockAnchor: true, layoutInCell: false,
      wrap: { type: TextWrappingType.NONE },
    },
  })
}

async function inlineChildren(node: JSONContent, context: Context): Promise<ParagraphChild[]> {
  const output: ParagraphChild[] = []
  for (const child of childrenOf(node)) {
    if (child.type === 'text') {
      if (child.marks?.some(mark => mark.type === 'textStyle' && mark.attrs?.lineHeight)) context.warnings.add('ระยะบรรทัดเฉพาะบางคำอาจต่างใน DOCX เพราะ Word กำหนดระยะบรรทัดเป็นรายย่อหน้า')
      const options = { ...context.runDefaults, ...runOptions(child) }
      // Keep the template's dotted underline across rich text and pasted underlined runs.
      if (context.runDefaults?.underline?.type === UnderlineType.DOTTED) options.underline = dottedUnderline
      const run = new TextRun(options)
      const link = child.marks?.find(mark => mark.type === 'link')?.attrs?.href
      if (typeof link === 'string' && /^(https?:\/\/|mailto:|tel:)/i.test(link)) output.push(new ExternalHyperlink({ link, children: [run] }))
      else { if (link) context.warnings.add('ลิงก์ที่มีรูปแบบ URL ไม่ปลอดภัยถูกส่งออกเป็นข้อความธรรมดา'); output.push(run) }
    } else if (child.type === 'hardBreak') output.push(new TextRun({ ...context.runDefaults, break: 1 }))
    else if (child.type === 'image') {
      const attrs = attrsOf(child)
      const source = String(attrs.src || context.model.assets.find(asset => asset.id === attrs.assetId)?.url || '')
      if (!source) throw new Error('ภาพในเอกสารไม่มีไฟล์ต้นฉบับ กรุณาอัปโหลดภาพอีกครั้ง')
      const loaded = await loadImage(source, context)
      const dimensions = pageDimensions(context.model.pageSettings)
      const maxWidth = (dimensions.width - context.model.pageSettings.margins.left - context.model.pageSettings.margins.right) * MM_TO_PX
      const width = Math.max(1, Math.min(maxWidth, numberValue(attrs.width, Math.min(loaded.width || 240, maxWidth))))
      const height = Math.max(1, numberValue(attrs.height, loaded.height && loaded.width ? width * loaded.height / loaded.width : 160))
      output.push(await imageRun(source, width, height, context, { alt: String(attrs.alt || attrs.title || 'ภาพประกอบ') }))
    } else if (child.type === 'pageBreak') output.push(new TextRun({ children: [new PageBreak()] }))
    else {
      context.warnings.add(`รูปแบบ ${child.type || 'ไม่รู้จัก'} ถูกส่งออกโดยคงข้อความภายในไว้`)
      output.push(...await inlineChildren(child, context))
    }
  }
  return output
}

function objectFloating(object: DocumentObject, afterText = false): IFloating | undefined {
  if (object.wrap === 'inline') return undefined
  return {
    horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: mmToEmu(object.x) },
    verticalPosition: {
      relative: object.anchor.kind === 'paragraph' ? VerticalPositionRelativeFrom.PARAGRAPH : VerticalPositionRelativeFrom.PAGE,
      offset: mmToEmu(object.anchor.kind === 'paragraph' ? object.anchor.offsetY || 0 : object.y),
    },
    allowOverlap: true, lockAnchor: true, layoutInCell: false,
    zIndex: Math.max(0, object.zIndex),
    wrap: { type: afterText ? TextWrappingType.NONE : object.wrap === 'top-bottom' ? TextWrappingType.TOP_AND_BOTTOM : TextWrappingType.SQUARE, side: TextWrappingSide.BOTH_SIDES },
    margins: { top: mmToEmu(1), right: mmToEmu(1), bottom: mmToEmu(1), left: mmToEmu(1) },
  }
}

async function objectRun(object: DocumentObject, context: Context, forceInline = false, afterText = false): Promise<ParagraphChild> {
  const floating = forceInline ? undefined : objectFloating(object, afterText)
  if (object.type === 'image') {
    const source = object.src || context.model.assets.find(asset => asset.id === object.assetId)?.url
    if (!source) throw new Error('รูปภาพไม่มีไฟล์ต้นฉบับ กรุณาอัปโหลดภาพอีกครั้งก่อนส่งออก')
    if (object.opacity !== 1) context.warnings.add('ความโปร่งใสของภาพไม่ถูกแปลงใน DOCX; ใช้ PDF เมื่อต้องการคงลักษณะภาพ')
    return imageRun(source, object.width * MM_TO_PX, object.height * MM_TO_PX, context, {
      floating, rotation: object.rotation, cover: true,
      outline: object.borderWidth && hexColor(object.border) ? { type: 'solidFill', solidFillType: 'rgb', value: hexColor(object.border)!, width: Math.round(object.borderWidth * 9525) } : { type: 'noFill' },
    })
  }
  let content: Paragraph[] | undefined
  if (object.type === 'textbox') {
    const textboxContext = { ...context, objectsByParagraph: new Map(), objectsByPage: new Map(), pagination: { ...context.pagination, pageHasAnchor: true } }
    const flattenTables = (nodes: JSONContent[]): JSONContent[] => nodes.flatMap<JSONContent>(node => {
      if (node.type === 'table') {
        context.warnings.add('ตารางในกล่องข้อความ DOCX ถูกแปลงเป็นข้อความ; ตารางในเนื้อหาเอกสารยังแก้ไขได้ตามปกติ')
        return tableRows(node).map(row => ({ type: 'paragraph', content: [{ type: 'text', text: childrenOf(row).map(textOf).join('\t') }] }))
      }
      if (node.type === 'recordInfoRow') {
        context.warnings.add('โครงแม่แบบภายในกล่องข้อความ DOCX ถูกแปลงเป็นย่อหน้า โดยคงข้อความทั้งหมดไว้')
        return [{ type: 'paragraph', content: [{ type: 'text', text: childrenOf(node).map(textOf).join('\t') }] }]
      }
      if (['recordBody', 'recordSignature', 'recordGroup'].includes(node.type || '')) {
        context.warnings.add('โครงแม่แบบภายในกล่องข้อความ DOCX ถูกแปลงเป็นย่อหน้า โดยคงข้อความทั้งหมดไว้')
        return flattenTables(childrenOf(node))
      }
      return [{ ...node, content: flattenTables(childrenOf(node)) }]
    })
    const blocks = await convertBlocks(flattenTables(childrenOf(object.content || { type: 'doc' })), textboxContext)
    content = blocks.filter((block): block is Paragraph => block instanceof Paragraph)
    if (!content.length) content = [wordParagraph()]
  }
  const transparency = Math.round((1 - object.opacity) * 100)
  const padding = numberValue(object.padding, 0) * 72 / 25.4
  if (object.type === 'textbox' && object.opacity !== 1) context.warnings.add('DOCX คงความโปร่งใสพื้นหลังและเส้นกรอบของกล่องข้อความ แต่ความโปร่งใสตัวอักษรอาจต่างจากหน้าเว็บ')
  return new ShapeRun({
    type: object.type === 'line' ? 'line' : object.type === 'textbox' || object.shape === 'rect' ? 'rectangle' : object.shape === 'ellipse' ? 'ellipse' : 'triangle',
    transformation: { width: object.width * MM_TO_PX, height: object.type === 'line' ? 0 : object.height * MM_TO_PX, rotation: object.rotation },
    floating,
    fill: object.type === 'line' || !hexColor(object.fill) ? 'none' : { color: hexColor(object.fill)!, transparency },
    line: object.borderWidth === 0 || !hexColor(object.border) ? 'none' : { color: hexColor(object.border)!, width: numberValue(object.borderWidth, 1) * 0.75, transparency },
    children: content,
    textOptions: { verticalAlignment: 'top', margins: { top: padding, right: padding, bottom: padding, left: padding }, wrap: true },
    altText: { name: object.type === 'textbox' ? 'กล่องข้อความ' : 'รูปทรง', description: object.type === 'textbox' ? textOf(object.content || {}) : 'รูปทรงในเอกสาร', title: 'วัตถุเอกสาร' },
  })
}

let thaiWords: Intl.Segmenter | undefined

// Word for Mac can treat a whole Thai phrase between spaces as one word.
// Give it optional (zero-width) word boundaries only in long distributed lines.
// Segment across formatting runs so a mark change cannot split a Thai syllable.
function withThaiWrapHints(node: JSONContent, context: Context): JSONContent {
  if (typeof Intl.Segmenter !== 'function') return node
  const children = childrenOf(node)
  const runs = children.map(child => child.type === 'text' ? child.text ?? '' : '\n')
  const text = runs.join('')
  // Leave short lines alone. Sizes are in half-points and page widths in twips.
  const halfEm = numberValue(context.runDefaults?.size, 32) * 5
  if (text.length * halfEm < contentWidth(context) || !/[ก-ฮ]/u.test(text)) return node

  thaiWords ??= new Intl.Segmenter('th', { granularity: 'word' })
  const breaks = new Set<number>()
  for (const { index, isWordLike } of thaiWords.segment(text)) {
    if (isWordLike && index > 0 && /[ก-ฮะ-ฺเ-ๅ็-๎]/u.test(text[index - 1]) && /[ก-ฮเ-ไ]/u.test(text[index])) {
      breaks.add(index)
    }
  }
  if (!breaks.size) return node

  let offset = 0
  const content = children.map((child, i) => {
    const start = offset
    offset += runs[i].length
    if (child.type !== 'text' || child.marks?.some(mark => mark.type === 'code' || mark.type === 'link')) return child
    const wrapped = runs[i].replace(/[ก-ฮเ-ไ]/gu, (letter, pos) => breaks.has(start + pos) ? '\u200B' + letter : letter)
    return wrapped === child.text ? child : { ...child, text: wrapped }
  })
  return { ...node, content }
}

async function paragraph(node: JSONContent, context: Context, list?: ListContext, preparedRuns?: ParagraphChild[]): Promise<Paragraph> {
  const attrs = attrsOf(node)
  recordOffsetWarning(node, context)
  const isTitle = attrs.role === 'recordTitle'
  const isSignaturePart = ['signatureName', 'signaturePosition', 'signatureLine'].includes(String(attrs.role))
  const defaults: IParagraphOptions = context.paragraphDefaults || (attrs.recordLine ? {
    spacing: { line: pxToTwips(26), lineRule: LineRuleType.EXACT },
  } : {})
  const writingLine = context.recordBody || attrs.recordLine
  const runDefaults = isTitle ? { ...context.runDefaults, ...recordRun(context, 4), bold: true, boldComplexScript: true }
    : writingLine ? { ...context.runDefaults, underline: dottedUnderline } : context.runDefaults
  const requestedAlignment = paragraphAlignments[String(attrs.textAlign)] || (isTitle || isSignaturePart ? AlignmentType.CENTER : defaults.alignment)
  const alignment = writingLine && (!requestedAlignment || requestedAlignment === AlignmentType.JUSTIFIED)
    ? AlignmentType.THAI_DISTRIBUTE : requestedAlignment
  const inline = alignment === AlignmentType.THAI_DISTRIBUTE && !preparedRuns ? withThaiWrapHints(node, context) : node
  const runs = preparedRuns ?? await inlineChildren(inline, { ...context, runDefaults })
  const attached = [...context.objectsByParagraph.get(String(attrs.id || '')) || []]
  if (!context.pagination.pageHasAnchor) {
    attached.push(...context.objectsByPage.get(context.pagination.explicitPage) || [])
    for (const signature of context.signaturesByPage.get(context.pagination.explicitPage) || []) {
      runs.push(await floatingSignature(signature, context))
    }
    context.signaturesByPage.delete(context.pagination.explicitPage)
    context.pagination.pageHasAnchor = true
  }
  let photoExtent = 0
  for (const object of attached) {
    if (context.placedObjects.has(object.id)) continue
    const afterText = context.recordTemplate && isTitle && object.type === 'image' && object.id.startsWith('record-image-')
      && object.wrap !== 'inline' && object.anchor.kind === 'paragraph' && object.anchor.id === attrs.id
    if (afterText && object.anchor.kind === 'paragraph') photoExtent = Math.max(photoExtent, Math.max(0, object.anchor.offsetY || 0) + object.height)
    runs.push(await objectRun(object, context, false, afterText))
    context.placedObjects.add(object.id)
  }
  const heading = node.type === 'heading' ? [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6][Math.max(0, Math.min(5, numberValue(attrs.level, 1) - 1))] : undefined
  const defaultLine = isTitle ? 264 : defaults.spacing?.line ?? Math.round((heading ? [1.3, 1.35, 1.4][Math.max(0, Math.min(2, numberValue(attrs.level, 1) - 1))] : 1.5) * 240)
  const indent = {
    ...defaults.indent,
    ...(list && !list.first ? { left: 360 * (list.level + 1) } : {}),
    ...(attrs.indent ? { left: numberValue(defaults.indent?.left) + mmToTwips(numberValue(attrs.indent)) } : {}),
    ...(attrs.rightIndent ? { right: numberValue(defaults.indent?.right) + mmToTwips(numberValue(attrs.rightIndent)) } : {}),
    ...(attrs.firstIndent !== null && attrs.firstIndent !== undefined ? numberValue(attrs.firstIndent) < 0
      ? { firstLine: undefined, hanging: pxToTwips(-numberValue(attrs.firstIndent)) }
      : { firstLine: pxToTwips(numberValue(attrs.firstIndent)), hanging: undefined } : {}),
  }
  // Match the PDF line grid for template text, but let images and larger fonts expand it.
  const exactLine = defaults.spacing?.lineRule === LineRuleType.EXACT
  const needsRoom = (child: JSONContent): boolean => {
    if (child.type === 'image') return true
    if (child.type !== 'text') return childrenOf(child).some(needsRoom)
    const size = numberValue(runOptions(child).size ?? context.runDefaults?.size, 32)
    return size * 10 > numberValue(defaultLine)
  }
  const lineRule = attrs.lineHeight || isTitle ? LineRuleType.AUTO
    : exactLine && childrenOf(node).some(needsRoom) ? LineRuleType.AT_LEAST
    : defaults.spacing?.lineRule || LineRuleType.AUTO
  const options: IParagraphOptions = {
    ...defaults,
    children: runs, heading, alignment,
    spacing: {
      before: Math.max(0, numberValue(attrs.spaceBefore, numberValue(defaults.spacing?.before) / 20)) * 20,
      after: Math.max(mmToTwips(photoExtent), Math.max(0, numberValue(attrs.spaceAfter, isTitle ? 6 : isSignaturePart ? 0 : numberValue(defaults.spacing?.after, 160) / 20)) * 20),
      line: attrs.lineHeight ? Math.round(Math.max(0.5, numberValue(attrs.lineHeight, 1.5)) * 240) : defaultLine,
      lineRule,
    },
    indent: Object.keys(indent).length ? indent : undefined,
    numbering: list?.first ? { reference: list.reference, level: Math.min(8, list.level) } : undefined,
    // Let Word underline each wrapped line. Only empty writing lines need a full-width rule.
    border: writingLine && !textOf(node).trim() ? { bottom: dottedBorder } : defaults.border,
    run: writingLine ? { underline: dottedUnderline } : defaults.run,
  }
  if (list) list.first = false
  return wordParagraph(options)
}

// Word tab stops are relative to the page's text area, including for indented signatures.
let recordMeasure: Promise<CanvasRenderingContext2D | null> | undefined

// A long value can pass the next tab stop. Word then skips that field entirely
// and pushes the rest of the line to the right. Borrow space from shorter fields.
async function fitInfoWidths(cells: JSONContent[], widths: number[], fontSize: number): Promise<number[] | null> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return widths
  recordMeasure ??= (async () => {
    const url = new URL('../../../../fonts/THSarabunNew.ttf', import.meta.url)
    const face = await new FontFace('RecordWordMeasure', `url("${url.href}")`).load()
    document.fonts.add(face)
    return document.createElement('canvas').getContext('2d')
  })().catch(() => null)
  const canvas = await recordMeasure
  if (!canvas) return widths
  canvas.font = `${fontSize}pt RecordWordMeasure`
  const minimum = cells.map(cell => pxToTwips(canvas.measureText(textOf(cell)).width + 12))
  const extra = minimum.reduce((sum, min, i) => sum + Math.max(0, min - widths[i]), 0)
  if (!extra) return widths
  const spare = widths.reduce((sum, size, i) => sum + Math.max(0, size - minimum[i]), 0)
  if (spare < extra) return null
  return widths.map((size, i) => Math.max(size, minimum[i]) - Math.max(0, size - minimum[i]) * extra / spare)
}

async function recordInfoRow(node: JSONContent, context: Context): Promise<Paragraph | null> {
  const cells = childrenOf(node)
  if (!cells.length) return null
  const compact = !!attrsOf(node).compact
  const width = contentWidth(context)
  const defaults = context.paragraphDefaults || {}
  const offset = numberValue(defaults.indent?.left)
  const runs: ParagraphChild[] = []
  const tabStops: TabStopDefinition[] = []
  const font = recordRun(context)
  const tab = (position: number, type: TabStopDefinition['type'], dotted = false) => {
    const target = Math.round(offset + Math.min(position, width - 1))
    if (target <= (tabStops.at(-1)?.position ?? offset)) return
    tabStops.push({ position: target, type, leader: dotted ? LeaderType.DOT : undefined })
    runs.push(new TextRun({ ...font, children: [new Tab()] }))
  }
  const preferred = cells.map(cell => {
    const attrs = attrsOf(cell)
    return attrs.unit === 'px' ? pxToTwips(numberValue(attrs.width)) : width * numberValue(attrs.width) / 100
  })
  const total = preferred.reduce((sum, size) => sum + size, 0)
  const fitted = compact || preferred.some(size => !size) || total > width + 1 ? preferred
    : await fitInfoWidths(cells, preferred, numberValue(font.size, 32) / 2)
  const sizes = fitted ?? preferred
  const auto = Math.max(0, width - total) / Math.max(1, sizes.filter(size => !size).length)
  // A line without a trailing role is centred together with the signing label.
  let start = compact && !textOf(cells[cells.length - 1]) ? Math.min(auto / 2, pxToTwips(20)) : 0
  for (const [index, cell] of cells.entries()) {
    recordOffsetWarning(cell, context)
    const attrs = attrsOf(cell)
    const size = sizes[index] ? sizes[index] * Math.min(1, width / total) : auto
    const end = start + size
    const dotted = attrs.dotted && !attrs.label
    if (dotted && !childrenOf(cell).length) {
      tab(end, TabStopType.LEFT, true)
    } else if (childrenOf(cell).length) {
      if (!fitted) {
        // When even the minimum widths exceed the page, let the editable text wrap.
        if (index) runs.push(new TextRun({ ...font, text: '  ' }))
      } else if (compact && index === 0 && !sizes[index]) tab(end, TabStopType.RIGHT)
      else if (dotted && attrs.textAlign !== 'left') {
        if (attrs.textAlign === 'right') tab(end - 60, TabStopType.RIGHT)
        else tab(start + size / 2, TabStopType.CENTER)
      } else tab(start, TabStopType.LEFT)
      const runDefaults = dotted ? { ...font, underline: dottedUnderline } : font
      runs.push(...await inlineChildren(cell, { ...context, runDefaults }))
    }
    start = end
  }
  return paragraph(node, {
    ...context, runDefaults: font,
    paragraphDefaults: {
      ...defaults, tabStops,
      alignment: cells.length === 1 ? paragraphAlignments[String(attrsOf(cells[0]).textAlign)] : AlignmentType.LEFT,
      spacing: { before: 0, after: compact ? 0 : pxToTwips(5), line: pxToTwips(compact ? 24 : 26), lineRule: LineRuleType.EXACT },
    },
  }, undefined, runs)
}

async function recordBlocks(node: JSONContent, context: Context): Promise<Block[]> {
  const attrs = attrsOf(node)
  recordOffsetWarning(node, context)
  if (node.type === 'recordInfoRow') {
    const row = await recordInfoRow(node, context)
    return row ? [row] : []
  }
  if (node.type === 'recordSectionTitle') {
    return [await paragraph({ ...node, type: 'paragraph', attrs: { ...attrs, spaceBefore: undefined } }, {
      ...context,
      runDefaults: { ...recordRun(context, 1), bold: true, boldComplexScript: true },
      paragraphDefaults: { spacing: { before: pxToTwips(Math.max(0, numberValue(attrs.spaceBefore))), after: 0, line: pxToTwips(27), lineRule: LineRuleType.EXACT } },
    })]
  }
  if (node.type === 'recordBody') {
    const line = pxToTwips(Math.max(1, numberValue(attrs.lineSpacing, 26)))
    const alignment = paragraphAlignments[String(attrs.align)]
    const bodyContext: Context = {
      ...context, recordBody: true,
      runDefaults: recordRun(context),
      paragraphDefaults: {
        alignment,
        spacing: { before: 0, after: pxToTwips(Math.max(0, numberValue(attrs.spaceAfter))), line, lineRule: LineRuleType.EXACT },
        indent: { firstLine: pxToTwips(Math.max(0, numberValue(attrs.firstIndent, 42))) },
      },
    }
    const children = childrenOf(node)
    // Only the first paragraph inherits the template's first-line indent.
    const blocks = await convertBlocks(children.map((child, index) =>
      index && child.type === 'paragraph' && child.attrs?.firstIndent == null
        ? { ...child, attrs: { ...child.attrs, firstIndent: 0 } }
        : child), bodyContext)
    // Keep blank writing lines editable, without splitting wrapped text into fixed rows.
    const lines = children.reduce((count, child) => count + (child.type === 'pageBreak' ? 0 : textOf(child).split('\n').length), 0)
    const minimum = Math.min(100, Math.max(1, numberValue(attrs.minLines, 1)))
    for (let n = lines; n < minimum; n++) blocks.push(await paragraph({ type: 'paragraph', attrs: { firstIndent: 0 } }, bodyContext))
    return blocks
  }
  if (node.type === 'recordSignature') {
    const width = Math.max(1, Math.min(contentWidth(context), pxToTwips(numberValue(attrs.width, 430))))
    const children = childrenOf(node)
    const imageWidth = numberValue(attrs.imageWidth, 144) || 144
    const imageHeight = numberValue(attrs.imageHeight, 44) || 44
    const imageScale = Math.min(1, Math.max(1, width / pxToTwips(1) - 16) / imageWidth)
    const signature: JSONContent[] = attrs.signatureEnabled && attrs.src && !attrs.imagePlacement ? [{
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [{ type: 'image', attrs: { src: attrs.src, assetId: attrs.assetId, width: imageWidth * imageScale, height: imageHeight * imageScale, alt: 'ลายเซ็น' } }],
    }] : []
    const free = contentWidth(context) - width
    const base = attrs.align === 'left' ? 0 : attrs.align === 'center' ? free / 2 : free
    const left = Math.round(Math.max(0, Math.min(free, base + pxToTwips(numberValue(attrs.offsetX)))))
    const space = attrs.signatureEnabled ? numberValue(attrs.imagePlacement?.space) : 0
    const top = Math.max(0, numberValue(attrs.marginTop, 16) + numberValue(attrs.offsetY) + space)
    const parts = [...signature, ...children]
    const blocks: Block[] = []
    for (const [index, part] of parts.entries()) {
      const partAttrs = attrsOf(part)
      const padded = { ...part, attrs: {
        ...partAttrs,
        spaceBefore: numberValue(partAttrs.spaceBefore) + (index === 0 ? top * 0.75 : 0),
        spaceAfter: numberValue(partAttrs.spaceAfter) + (index === parts.length - 1 ? 4.5 : 0),
      } }
      blocks.push(...await convertBlocks([padded], {
        ...context, availableWidth: width, runDefaults: recordRun(context),
        paragraphDefaults: {
          indent: { left, right: free - left }, alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0, line: pxToTwips(24), lineRule: LineRuleType.EXACT },
        },
      }))
    }
    return blocks
  }
  if (node.type === 'recordGroup') {
    const top = Math.max(0, numberValue(attrs.spaceBefore))
    const borderTop = !!attrs.borderTop && attrs.borderTop !== 'none'
    return [...top || borderTop ? [recordSpacer(top, borderTop)] : [], ...await convertBlocks(childrenOf(node), context)]
  }
  return [await paragraph({ ...node, type: 'paragraph' }, context)]
}

// RecordEditorTemplate supplies a five-column attendance list. Keep other authored tables intact.
function isRoster(node: JSONContent): boolean {
  const rows = tableRows(node)
  if (attrsOf(node).columnSize !== '8,20,32,22,18' && textOf(rows[0] || {}) !== 'ลำดับที่\nรหัสนักศึกษา\nชื่อ - ชื่อสกุล\nลายมือชื่อ\nหมายเหตุ') return false
  return rows.length > 0 && childrenOf(rows[0]).every(cell => cell.type === 'tableHeader')
    && rows.every(row => childrenOf(row).length === 5 && childrenOf(row).every(cell =>
      childrenOf(cell).length === 1 && childrenOf(cell)[0].type === 'paragraph'
      && numberValue(cell.attrs?.colspan, 1) === 1 && numberValue(cell.attrs?.rowspan, 1) === 1))
}

async function rosterParagraphs(node: JSONContent, context: Context): Promise<Paragraph[]> {
  const result: Paragraph[] = []
  const width = contentWidth(context)
  const font = recordRun(context)
  const tabStops = [0.11, 0.31, 0.63, 0.82].map(position => ({ type: TabStopType.LEFT, position: Math.round(position * width) }))
  for (const [index, row] of tableRows(node).entries()) {
    const runs: ParagraphChild[] = []
    for (const [column, cell] of childrenOf(row).entries()) {
      if (column) runs.push(new TextRun({ ...font, children: [new Tab()] }))
      const runDefaults = index ? font : { ...font, bold: true, boldComplexScript: true }
      runs.push(...await inlineChildren(childrenOf(cell)[0], { ...context, runDefaults }))
    }
    result.push(wordParagraph({
      children: runs, tabStops,
      spacing: { before: 0, after: 0, line: pxToTwips(44), lineRule: LineRuleType.AT_LEAST },
      border: { bottom: dottedBorder, between: dottedBorder },
    }))
  }
  return result
}

async function convertBlocks(nodes: JSONContent[], context: Context, list?: ListContext): Promise<Block[]> {
  const output: Block[] = []
  for (const node of nodes) {
    if (recordNodeTypes.has(node.type || '')) output.push(...await recordBlocks(node, context))
    else if (['paragraph', 'heading'].includes(node.type || '')) output.push(await paragraph(node, context, list))
    else if (node.type === 'pageBreak') {
      output.push(wordParagraph({ children: [new TextRun({ children: [new PageBreak()] })], spacing: { before: 0, after: 0 } }))
      context.pagination.explicitPage++
      context.pagination.pageHasAnchor = false
    } else if (node.type === 'bulletList' || node.type === 'orderedList') {
      const level = list ? Math.min(8, list.level + 1) : 0
      const reference = `editor-list-${context.numbering.length + 1}`
      const start = Math.max(1, numberValue(attrsOf(node).start, 1))
      context.numbering.push({ reference, levels: Array.from({ length: 9 }, (_, index) => ({
        level: index, format: node.type === 'bulletList' ? LevelFormat.BULLET : LevelFormat.DECIMAL,
        text: node.type === 'bulletList' ? ['•', '◦', '▪'][index % 3] : `%${index + 1}.`, start,
        alignment: AlignmentType.LEFT,
        style: { run: { font: context.recordTemplate ? recordFont : 'Sarabun' }, paragraph: { indent: { left: 360 * (index + 1), hanging: 240 } } },
      })) })
      for (const item of childrenOf(node)) output.push(...await convertBlocks(childrenOf(item), context, { reference, level, first: true }))
    } else if (node.type === 'table' && context.model.pageSettings.template === 'weekly-record' && isRoster(node)) {
      output.push(...await rosterParagraphs(node, context))
    } else if (node.type === 'table') {
      const rows: TableRow[] = []
      for (const row of tableRows(node)) {
        const cells: TableCell[] = []
        for (const cell of childrenOf(row)) {
          const attrs = attrsOf(cell)
          const alignment = paragraphAlignments[String(attrs.textAlign ?? attrs.align)]
          const cellContext = alignment ? { ...context, paragraphDefaults: { ...context.paragraphDefaults, alignment } } : context
          const content = await convertBlocks(cell.type === 'tableHeader' ? headerCellContent(childrenOf(cell)) : childrenOf(cell), cellContext)
          if (!content.length || content[content.length - 1] instanceof Table) content.push(wordParagraph())
          cells.push(new TableCell({
            children: content,
            columnSpan: Math.max(1, numberValue(attrs.colspan, 1)), rowSpan: Math.max(1, numberValue(attrs.rowspan, 1)),
            shading: cell.type === 'tableHeader' || attrs.backgroundColor ? { type: ShadingType.CLEAR, fill: hexColor(attrs.backgroundColor) || 'EFF6FF' } : undefined,
            margins: { top: 80, right: 100, bottom: 80, left: 100 },
          }))
        }
        if (cells.length) rows.push(new TableRow({ children: cells, tableHeader: childrenOf(row).every(cell => cell.type === 'tableHeader') }))
      }
      const dimensions = pageDimensions(context.model.pageSettings)
      const contentWidth = mmToTwips(dimensions.width - context.model.pageSettings.margins.left - context.model.pageSettings.margins.right)
      const percentages = String(attrsOf(node).columnSize || '').split(',').map(Number).filter(value => Number.isFinite(value) && value > 0)
      const total = percentages.reduce((sum, value) => sum + value, 0)
      const columnWidths = total > 0 ? percentages.map(value => Math.round(contentWidth * value / total)) : undefined
      if (rows.length) output.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths, layout: columnWidths ? TableLayoutType.FIXED : undefined }))
    } else if (node.type === 'image') output.push(wordParagraph({ children: await inlineChildren({ type: 'paragraph', content: [node] }, context) }))
    else if (node.type === 'horizontalRule') output.push(wordParagraph({ border: { bottom: { color: '94A3B8', style: BorderStyle.SINGLE, size: 6 } } }))
    else if (node.type === 'blockquote') {
      const quoted = await convertBlocks(childrenOf(node), context)
      output.push(...quoted)
      context.warnings.add('รูปแบบกรอบย่อหน้าอ้างอิงใน DOCX อาจต่างจากหน้าเว็บ โดยคงข้อความและรูปแบบตัวอักษรไว้')
    } else if (node.type === 'codeBlock') output.push(wordParagraph({ children: [new TextRun({ text: textOf(node), font: 'Courier New' })] }))
    else {
      context.warnings.add(`รูปแบบ ${node.type || 'ไม่รู้จัก'} ถูกส่งออกโดยคงข้อความภายในไว้`)
      if (node.type === 'text') output.push(wordParagraph({ children: [new TextRun(runOptions(node))] }))
      else output.push(...await convertBlocks(childrenOf(node), context, list))
    }
  }
  return output
}

// Page numbers, paragraph IDs and floating objects are local to each teaching record.
async function buildSection(model: WebDocument, options: DocxExportOptions, shared: Pick<Context, 'numbering' | 'warnings'>, weekly: boolean): Promise<ISectionOptions> {
  const context: Context = { model, options, ...shared, images: new Map(), objectsByParagraph: new Map(), objectsByPage: new Map(), signaturesByPage: new Map(), placedObjects: new Set(), pagination: { explicitPage: 1, pageHasAnchor: false }, recordTemplate: isRecordTemplate(model.content) }
  for (const { index } of signers) {
    const attrs = findSignature(model.content, index)?.attrs
    if (!attrs?.signatureEnabled || !attrs.src || !attrs.imagePlacement) continue
    const page = attrs.imagePlacement.page as number
    const signatures = context.signaturesByPage.get(page) || []
    signatures.push(attrs)
    context.signaturesByPage.set(page, signatures)
  }
  for (const object of [...model.objects].sort((left, right) => left.zIndex - right.zIndex)) {
    if (object.anchor.kind === 'paragraph') {
      const objects = context.objectsByParagraph.get(object.anchor.id) || []
      objects.push(object)
      context.objectsByParagraph.set(object.anchor.id, objects)
    } else {
      const objects = context.objectsByPage.get(object.anchor.page) || []
      objects.push(object)
      context.objectsByPage.set(object.anchor.page, objects)
    }
  }
  const blocks = await convertBlocks(childrenOf(model.content), context)
  if (!blocks.length) blocks.push(await paragraph({ type: 'paragraph' }, context))
  for (const signatures of context.signaturesByPage.values()) {
    blocks.push(wordParagraph({ children: await Promise.all(signatures.map(signature => floatingSignature(signature, context))) }))
    context.warnings.add('ตำแหน่งลายเซ็นบนหน้าที่แบ่งอัตโนมัติอาจต่างใน DOCX ใช้ PDF เพื่อคงตำแหน่งตามหน้าจัดเอกสาร')
  }
  for (const object of model.objects) {
    if (context.placedObjects.has(object.id)) continue
    blocks.push(wordParagraph({ children: [await objectRun(object, context, true)] }))
    context.warnings.add(object.anchor.kind === 'paragraph'
      ? 'วัตถุที่ไม่พบย่อหน้าอ้างอิงถูกวางท้ายเอกสารแบบในบรรทัดเพื่อรักษาเนื้อหาทั้งหมด'
      : `วัตถุหน้า ${object.anchor.page} ถูกวางท้ายเอกสารแบบในบรรทัด เพราะ DOCX ไม่ทราบจุดแบ่งหน้าอัตโนมัติของเว็บ`)
  }
  if (model.objects.some(object => object.wrap !== 'inline')) context.warnings.add('DOCX ใช้วัตถุที่แก้ไขได้และการล้อมข้อความของ Word; การแบ่งหน้าและตำแหน่งวัตถุอาจต่างจากหน้าเว็บ ควรใช้ PDF เมื่อต้องการคงหน้าพิมพ์')
  const settings = model.pageSettings
  const dimensions = pageDimensions(settings)
  const borderColor = hexColor(settings.border)
  const border = borderColor ? { color: borderColor, size: 8, style: BorderStyle.SINGLE, space: 12 } : undefined
  // Match Word's built-in Header. Keep spacing on the style, with no empty text runs.
  const headerText = (settings.header || '').replace(/[\r\n\u2028\u2029]+/g, ' ').trim()
  const header = new Header({ children: [new Paragraph({ style: 'Header', text: headerText || undefined })] })
  const footerRuns: TextRun[] = []
  if (settings.footer) footerRuns.push(new TextRun(settings.footer))
  if (settings.pageNumbers) {
    if (footerRuns.length) footerRuns.push(new TextRun('  |  '))
    footerRuns.push(new TextRun({ children: ['หน้า ', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES] }))
  }
  return {
    properties: { type: weekly ? SectionType.NEXT_PAGE : undefined, page: {
      // docx applies landscape itself; provide the physical portrait pair to avoid swapping twice.
      size: { width: mmToTwips(Math.min(dimensions.width, dimensions.height)), height: mmToTwips(Math.max(dimensions.width, dimensions.height)), orientation: settings.orientation },
      margin: { top: mmToTwips(settings.margins.top), right: mmToTwips(settings.margins.right), bottom: mmToTwips(settings.margins.bottom), left: mmToTwips(settings.margins.left), header: mmToTwips(Math.min(8, settings.margins.top / 2)), footer: mmToTwips(Math.min(8, settings.margins.bottom / 2)) },
      borders: border ? { pageBorderTop: border, pageBorderRight: border, pageBorderBottom: border, pageBorderLeft: border } : undefined,
    } },
    headers: { default: header },
    footers: weekly || footerRuns.length ? { default: new Footer({ children: [wordParagraph({ children: footerRuns, alignment: AlignmentType.RIGHT })] }) } : undefined,
    children: blocks,
  }
}

async function buildDocx(models: WebDocument[], options: DocxExportOptions, title?: string) {
  if (!Array.isArray(models) || !models.length) throw new Error('ไม่พบบันทึกหลังสอนในสัปดาห์นี้')
  const [model] = models
  const context = { model, recordTemplate: isRecordTemplate(model.content) }
  const shared: Pick<Context, 'numbering' | 'warnings'> = { numbering: [], warnings: new Set() }
  const sections: ISectionOptions[] = []
  for (const entry of models) {
    sections.push(await buildSection(entry, options, shared, models.length > 1))
  }
  const background = hexColor(model.pageSettings.background)
  const document = new DocxDocument({
    compatibility: context.recordTemplate ? { doNotExpandShiftReturn: true } : undefined,
    title: title ?? model.title, creator: 'Sena Reflection', revision: model.revision,
    // Use Word's default white paper without adding a page background object.
    background: background && background !== 'FFFFFF' ? { color: background } : undefined,
    styles: { paragraphStyles: [{
      id: 'Header', name: 'header', basedOn: 'Normal',
      paragraph: { ...wordPagination, spacing: { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO } },
    }], default: {
      document: { run: { ...(context.recordTemplate ? recordRun(context) : { font: 'Sarabun', size: 32, sizeComplexScript: 32, color: '172033' }), language: thaiLanguage }, paragraph: { ...wordPagination, spacing: { after: 160, line: 360, lineRule: LineRuleType.AUTO } } },
      heading1: { run: { font: context.recordTemplate ? recordFont : 'Sarabun', size: 60, sizeComplexScript: 60, bold: true, boldComplexScript: true, color: '172033' }, paragraph: { ...wordPagination, spacing: { before: 280, after: 160 } } },
      heading2: { run: { font: context.recordTemplate ? recordFont : 'Sarabun', size: 46, sizeComplexScript: 46, bold: true, boldComplexScript: true, color: '172033' }, paragraph: { ...wordPagination, spacing: { before: 240, after: 160 } } },
      heading3: { run: { font: context.recordTemplate ? recordFont : 'Sarabun', size: 38, sizeComplexScript: 38, bold: true, boldComplexScript: true, color: '172033' }, paragraph: { ...wordPagination, spacing: { before: 200, after: 160 } } },
      heading4: { paragraph: wordPagination },
      heading5: { paragraph: wordPagination },
      heading6: { paragraph: wordPagination },
      title: { paragraph: wordPagination },
      listParagraph: { paragraph: wordPagination },
    } },
    numbering: { config: shared.numbering },
    sections,
  })
  return { document, warnings: [...shared.warnings] }
}

/** Convert the canonical JSON to editable Word paragraphs/tables/drawings, without HTML or screenshots. */
export async function buildDocumentDocx(model: WebDocument, options: DocxExportOptions = {}) {
  return buildDocx([model], options)
}

export async function weeklyRecordDocx(models: WebDocument[], title: string, options: DocxExportOptions = {}): Promise<Blob> {
  const { document } = await buildDocx(models, options, title)
  return Packer.toBlob(document)
}

export async function exportDocx(model: WebDocument): Promise<{ blob: Blob; warnings: string[] }> {
  const result = await buildDocumentDocx(model)
  return { blob: await Packer.toBlob(result.document), warnings: result.warnings }
}

export { documentPrintPageGeometry, openDocumentPrint } from './document-print'
