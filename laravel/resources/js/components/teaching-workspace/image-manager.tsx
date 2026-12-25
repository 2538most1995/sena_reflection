import { appUrl } from '@/lib/app-url'
import { ArrowLeft, ArrowRight, Camera, DotsSixVertical, ImageSquare, Plus, Trash, UploadSimple, WarningCircle } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { cn } from '@/lib/utils'
import type { TeachingDraftImage } from './types'

type Props = {
  images: TeachingDraftImage[]
  busy: boolean
  onUpload: (files: File[]) => Promise<void>
  onDelete: (image: TeachingDraftImage) => Promise<void>
  onReorder: (imageIds: string[]) => Promise<void>
}

function formatSize(bytes: number): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function ImageManager({ images, busy, onUpload, onDelete, onReorder }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [selectionError, setSelectionError] = useState<string | null>(null)
  const validCount = [0, 2, 4].includes(images.length)

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= images.length) return
    const next = [...images]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    void onReorder(next.map((image) => image.id))
  }

  const addFiles = (files: File[]) => {
    const available = Math.max(0, 4 - images.length)
    const invalid = files.filter((file) => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)
    const valid = files.filter((file) => !invalid.includes(file))
    setSelectionError(
      invalid.length
        ? `ไม่ได้เพิ่ม ${invalid.length} ไฟล์: ใช้ JPG, PNG หรือ WEBP ขนาดไม่เกิน 5 MB ต่อรูป`
        : valid.length > available
          ? `เพิ่มได้อีก ${available} รูป ไฟล์ที่เกินจำนวนยังไม่ได้เพิ่ม`
          : null,
    )
    void onUpload(valid.slice(0, available))
    if (inputRef.current) inputRef.current.value = ''
  }

  return (
    <section aria-labelledby="workspace-images-heading" className="grid gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconBadge tone="indigo" size="md">
            <Camera size={19} weight="duotone" />
          </IconBadge>
          <div>
            <h3 id="workspace-images-heading" className="font-semibold text-foreground">
              รูปภาพประกอบ ({images.length}/4 รูป)
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">อัปโหลด 0, 2 หรือ 4 รูป แล้วลากหรือใช้ปุ่มลูกศรเพื่อจัดลำดับก่อนลงเอกสาร</p>
          </div>
        </div>
        <Button type="button" data-workspace-field="images" aria-describedby={!validCount ? 'image-count-error' : undefined} variant="outline" size="sm" className="rounded-xl" disabled={busy || images.length >= 4} onClick={() => inputRef.current?.click()}>
          <UploadSimple size={16} weight="duotone" className="text-primary" />
          เพิ่มรูป
        </Button>
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="เลือกไฟล์รูปภาพประกอบ" onChange={(event) => addFiles(Array.from(event.target.files || []))} />
      </div>

      {!validCount && (
        <div id="image-count-error" className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <WarningCircle size={17} weight="duotone" className="mt-0.5 shrink-0" />
          ขณะเป็นร่างเก็บ {images.length} รูปได้ แต่ก่อนยืนยันต้องมี 0, 2 หรือ 4 รูป
        </div>
      )}
      {selectionError && (
        <p role="alert" className="text-xs text-destructive">
          {selectionError}
        </p>
      )}

      {images.length ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {images.map((image, index) => (
            <article
              key={image.id}
              draggable={!busy}
              onDragStart={() => setDraggedId(image.id)}
              onDragEnd={() => setDraggedId(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                const from = images.findIndex((item) => item.id === draggedId)
                if (from >= 0) move(from, index)
                setDraggedId(null)
              }}
              className={cn(
                'group overflow-hidden rounded-2xl border border-border/80 bg-card transition-[border-color,box-shadow,opacity] duration-150',
                draggedId === image.id ? 'opacity-50' : 'hover:border-primary/40 hover:shadow-sm',
              )}
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-muted">
                <img loading="lazy" decoding="async" src={appUrl(image.url)} alt={`รูปประกอบลำดับ ${index + 1}`} className="size-full object-cover" />
                <span className="absolute left-2 top-2 grid size-7 place-items-center rounded-lg bg-slate-900/75 text-xs font-bold text-white backdrop-blur-xs">{index + 1}</span>
                <span className="absolute right-2 top-2 grid size-7 cursor-grab place-items-center rounded-lg bg-white/90 text-slate-700 shadow-xs backdrop-blur-xs" aria-hidden="true">
                  <DotsSixVertical size={16} weight="bold" />
                </span>
              </div>
              <div className="grid gap-2 p-2.5">
                <div className="min-w-0">
                  <b className="block truncate text-xs font-medium text-foreground">{image.original_name || `รูปที่ ${index + 1}`}</b>
                  <small className="text-[10px] text-muted-foreground">{formatSize(image.size_bytes)}</small>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex gap-1">
                    <Button type="button" variant="ghost" size="icon" className="size-8 rounded-lg" disabled={busy || index === 0} onClick={() => move(index, index - 1)} aria-label={`เลื่อนรูป ${index + 1} ไปทางซ้าย`}>
                      <ArrowLeft size={15} />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-8 rounded-lg" disabled={busy || index === images.length - 1} onClick={() => move(index, index + 1)} aria-label={`เลื่อนรูป ${index + 1} ไปทางขวา`}>
                      <ArrowRight size={15} />
                    </Button>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`นำ “${image.original_name || `รูปที่ ${index + 1}`}” ออกจากร่างหรือไม่`)) void onDelete(image)
                    }}
                    aria-label={`ลบรูป ${index + 1}`}
                  >
                    <Trash size={15} />
                  </Button>
                </div>
              </div>
            </article>
          ))}
          {images.length < 4 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="focus-ring flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-muted/20 p-4 text-center transition-colors hover:border-primary/40 hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconBadge tone="blue" size="md">
                <Plus size={18} weight="bold" />
              </IconBadge>
              <span className="text-xs font-semibold text-foreground">เพิ่มรูปภาพ</span>
              <small className="text-[11px] text-muted-foreground">ได้อีก {4 - images.length} รูป</small>
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="focus-ring grid min-h-40 cursor-pointer place-items-center rounded-2xl border border-dashed border-border bg-muted/20 px-5 py-6 text-center transition-all duration-150 hover:border-primary/40 hover:bg-accent/50 active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>
            <IconBadge tone="indigo" size="lg" className="mx-auto">
              <Camera size={22} weight="duotone" />
            </IconBadge>
            <b className="mt-3 block text-sm font-semibold text-foreground">เพิ่มรูปภาพการจัดกิจกรรม</b>
            <small className="mt-1 block text-xs text-muted-foreground">รองรับ JPG, PNG หรือ WEBP ไม่เกิน 5 MB ต่อรูป (0, 2 หรือ 4 รูป)</small>
          </span>
        </button>
      )}

      {busy && (
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground" role="status">
          <ImageSquare size={17} className="animate-pulse text-primary" />
          กำลังจัดการรูป กรุณาอย่าปิดหน้านี้
        </div>
      )}
    </section>
  )
}
