import type { JSONContent } from '@tiptap/core'

export type SignatureImagePlacement = { page: number; x: number; y: number; space: number }

export const signers = [
  { index: 1, label: 'ผู้บันทึก' },
  { index: 2, label: 'หัวหน้างาน' },
  { index: 3, label: 'ผู้อำนวยการ' },
] as const

export function findSignature(node: JSONContent, index: number): JSONContent | undefined {
  if (node.type === 'recordSignature' && Number(node.attrs?.index) === index) return node
  for (const child of node.content ?? []) {
    const match = findSignature(child, index)
    if (match) return match
  }
}

export function updateSignature(content: JSONContent, index: number, attributes: NonNullable<JSONContent['attrs']>): JSONContent {
  const signature = findSignature(content, index)
  if (!signature) return content
  const visit = (node: JSONContent): JSONContent => {
    if (node === signature) return { ...node, attrs: { ...node.attrs, ...attributes } }
    if (!node.content) return node
    const children = node.content.map(visit)
    return children.some((child, index) => child !== node.content?.[index]) ? { ...node, content: children } : node
  }
  return visit(content)
}
