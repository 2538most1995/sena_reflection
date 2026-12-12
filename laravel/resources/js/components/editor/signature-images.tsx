import * as Dialog from '@radix-ui/react-dialog'
import type { JSONContent } from '@tiptap/core'
import { PenLine } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { documentRequest } from '@/lib/document-api'
import type { DocumentAsset, WebDocument } from '@/lib/document-model'
import { findSignature, signers } from '@/lib/document-signatures'

export function SignatureImages({ document, disabled, onUpdate }: {
  document: WebDocument
  disabled: boolean
  onUpdate: (index: number, attributes: NonNullable<JSONContent['attrs']>, asset?: DocumentAsset) => void
}) {
  const [open, setOpen] = useState(false)
  const [uploading, setUploading] = useState<number | null>(null)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const selected = useRef<number | null>(null)
  const slots = signers.flatMap(signer => {
    const node = findSignature(document.content, signer.index)
    return node ? [{ ...signer, node }] : []
  })
  if (!slots.length) return null

  const upload = async (file: File | undefined) => {
    const index = selected.current
    const node = slots.find(slot => slot.index === index)?.node
    if (!file || index === null || !node || uploading !== null) return
    setError('')
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError('เลือกไฟล์ PNG, JPG หรือ WebP ขนาดไม่เกิน 5 MB')
      return
    }

    setUploading(index)
    try {
      const body = new FormData()
      body.append('file', file)
      const { asset } = await documentRequest<{ asset: DocumentAsset }>(`/api/documents/${document.id}/assets`, { method: 'POST', body })
      const scale = Math.min(144 / asset.width, 44 / asset.height)
      onUpdate(index, {
        assetId: asset.id,
        src: asset.url,
        imageWidth: Math.max(1, Math.round(asset.width * scale)),
        imageHeight: Math.max(1, Math.round(asset.height * scale)),
        signatureEnabled: node.attrs?.assetId ? Boolean(node.attrs.signatureEnabled) : true,
      }, asset)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'อัปโหลดรูปลายเซ็นไม่สำเร็จ')
    } finally {
      setUploading(null)
    }
  }

  return <Dialog.Root open={open} onOpenChange={next => {
    if (uploading !== null) return
    setError('')
    setOpen(next)
  }}>
    <Dialog.Trigger asChild><Button type="button" size="sm" variant="outline" disabled={disabled}><PenLine size={16} />จัดการลายเซ็น</Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="de-dialog-overlay" />
      <Dialog.Content className="de-dialog">
        <Dialog.Title className="text-lg font-semibold">จัดการรูปลายเซ็น</Dialog.Title>
        <Dialog.Description className="mt-1 text-sm text-muted-foreground">เปิดใช้รูปลายเซ็นของผู้ลงนาม แล้วลากรูปบนหน้ากระดาษเพื่อวางหน้าข้อความ</Dialog.Description>
        <div className="mt-4 grid gap-3">
          {slots.map(({ index, label, node }) => {
            const src = node.attrs?.src as string | undefined
            const enabled = Boolean(src && node.attrs?.signatureEnabled)
            return <section key={index} aria-label={label} className="grid gap-3 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">{label}</h3>
                <label className="flex items-center gap-2 text-xs">
                  <Switch aria-label={`ใช้ลายเซ็น${label}`} checked={enabled} disabled={!src || disabled || uploading !== null} onCheckedChange={signatureEnabled => onUpdate(index, { signatureEnabled })} />
                  ใช้ลายเซ็น
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {src ? <span className="grid min-h-12 w-36 place-items-center rounded-md border bg-white"><img src={src} alt={`ตัวอย่างลายเซ็น${label}`} className="max-h-11 max-w-full object-contain" /></span> :
                  <span className="text-xs text-muted-foreground">ยังไม่มีรูปลายเซ็น</span>}
                <Button type="button" size="sm" variant="outline" disabled={disabled || uploading !== null} onClick={() => {
                  selected.current = index
                  fileInput.current?.click()
                }}>{uploading === index ? 'กำลังอัปโหลด…' : src ? 'เปลี่ยนรูป' : 'เพิ่มรูป'}</Button>
              </div>
            </section>
          })}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
        <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          void upload(file)
        }} />
        <div className="mt-4 flex justify-end"><Dialog.Close asChild><Button type="button" disabled={uploading !== null}>เสร็จแล้ว</Button></Dialog.Close></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}
