import * as Dialog from '@radix-ui/react-dialog'
import { CaretLeft, CaretRight, FileDoc, ImageSquare, SpinnerGap, X } from '@phosphor-icons/react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { actionAlert } from '@/lib/action-alert'
import { appUrl } from '@/lib/app-url'
import type { WeekGroup } from '@/lib/dashboard-records'
import { cn, thaiDate } from '@/lib/utils'

function Thumbnail({ url }: { url: string }) {
  const [failed, setFailed] = useState(false)
  return failed
    ? <ImageSquare aria-hidden className="size-full p-1 text-muted-foreground" />
    : <img src={appUrl(url) + '?thumbnail=1'} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(true)} />
}

export function WeeklyPhotos({ group }: { group: WeekGroup }) {
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState(false)
  const { photos, week } = group
  if (!photos.length) return <span className="text-xs text-muted-foreground">ไม่มีรูป</span>
  const current = photos[index] || photos[0]
  const select = (next: number) => {
    setFailed(false)
    setIndex((next + photos.length) % photos.length)
  }
  const label = `รูปกิจกรรมสัปดาห์ที่ ${week} · ${group.tambonName}`

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" aria-label={`ดู${label} จำนวน ${photos.length} รูป`} title="คลิกดูรูปกิจกรรม"
          className="group inline-flex min-h-9 items-center gap-2 rounded-lg px-1 text-xs font-medium text-foreground transition-colors hover:bg-primary/5 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary"
          onClick={event => {
            event.stopPropagation()
            const target = (event.target as HTMLElement).closest<HTMLElement>('[data-photo]')
            select(Number(target?.dataset.photo || 0))
          }}>
          <span className="flex -space-x-3" aria-hidden>
            {photos.slice(0, 4).map((photo, i) => (
              <span key={photo.url} data-photo={i} className={cn('relative size-7 overflow-hidden rounded-md border-2 border-card bg-muted shadow-sm transition-transform group-hover:rotate-0 hover:z-10 hover:scale-110', ['-rotate-6', '-rotate-2', 'rotate-3', 'rotate-6'][i])}>
                <Thumbnail url={photo.url} />
              </span>
            ))}
          </span>
          <span className="whitespace-nowrap tabular-nums">{photos.length} รูป</span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/75" onClick={event => event.stopPropagation()} />
        <Dialog.Content className="fixed inset-2 z-50 mx-auto flex max-w-5xl flex-col overflow-hidden rounded-2xl bg-card shadow-xl sm:inset-6"
          onClick={event => event.stopPropagation()}
          onKeyDown={event => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault()
              select(index + (event.key === 'ArrowRight' ? 1 : -1))
            }
          }}>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-sm font-semibold">{label}</Dialog.Title>
              <Dialog.Description aria-live="polite" className="text-xs text-muted-foreground">
                {[`รูปที่ ${index + 1} จาก ${photos.length}`, current.level, current.date && thaiDate(current.date)].filter(Boolean).join(' · ')}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild><Button variant="outline" size="icon" aria-label="ปิดรูป"><X /></Button></Dialog.Close>
          </div>
          <div className="relative grid min-h-0 flex-1 place-items-center bg-slate-950">
            {failed ? <p role="alert" className="text-sm text-white">โหลดรูปไม่สำเร็จ</p>
              : <img key={current.url} className="absolute inset-0 size-full object-contain" src={appUrl(current.url)} alt={`รูปกิจกรรมที่ ${index + 1}`} onError={() => setFailed(true)} />}
            {photos.length > 1 && <>
              <Button className="absolute left-2 rounded-full" variant="outline" size="icon" onClick={() => select(index - 1)} aria-label="รูปก่อนหน้า"><CaretLeft /></Button>
              <Button className="absolute right-2 rounded-full" variant="outline" size="icon" onClick={() => select(index + 1)} aria-label="รูปถัดไป"><CaretRight /></Button>
            </>}
          </div>
          <div className="flex gap-2 overflow-x-auto p-3">
            {photos.map((photo, i) => (
              <button key={photo.url} type="button" aria-label={`แสดงรูปที่ ${i + 1}`} aria-pressed={index === i}
                onClick={() => select(i)} className="size-12 shrink-0 overflow-hidden rounded-lg border bg-muted first:ml-auto last:mr-auto aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-1">
                <Thumbnail url={photo.url} />
              </button>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function WeeklyPhotoWord({ group }: { group: WeekGroup }) {
  const [busy, setBusy] = useState(false)
  const label = `ดาวน์โหลด Word รวมรูปกิจกรรมสัปดาห์ที่ ${group.week} · ${group.tambonName}`
  async function download() {
    if (busy || !group.photos.length) return
    setBusy(true)
    try {
      const { weeklyPhotoDocx } = await import('@/lib/document-export')
      const blob = await weeklyPhotoDocx(group, group.photos.map(photo => ({ ...photo, url: appUrl(photo.url), date: photo.date && thaiDate(photo.date) })))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `ภาพกิจกรรม-${group.tambonName}-สัปดาห์ที่-${group.week}-ภาค-${group.semester}-${group.year}.docx`.replace(/[\\/:*?"<>|]/g, '_')
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (error) {
      actionAlert.error('ดาวน์โหลด Word ไม่สำเร็จ', error instanceof Error ? error.message : 'กรุณาลองใหม่อีกครั้ง')
    } finally {
      setBusy(false)
    }
  }
  return <Button type="button" variant="outline" size="xs" aria-label={label} title={group.photos.length ? label : 'สัปดาห์นี้ไม่มีรูปกิจกรรม'}
    disabled={busy || !group.photos.length} aria-busy={busy} onClick={event => { event.stopPropagation(); void download() }}>
    {busy ? <SpinnerGap size={14} className="animate-spin" /> : <FileDoc size={14} weight="duotone" className="text-blue-600" />} Word
  </Button>
}
