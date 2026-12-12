import { appUrl } from '@/lib/app-url'
import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, CheckCircle, FilePdf, ImageSquare, Info, NotePencil, ShieldCheck, UsersThree, WarningCircle, X } from '@phosphor-icons/react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { cn, thaiDate } from '@/lib/utils'
import type { LevelCode, TeachingDraftImage, TeachingDraftPayload } from './types'
import { selectedTeachingLevels, teachingLevels } from './types'
import { reviewIssues, teachingAttendanceCounts, teachingSaveSummary, type LevelIssue } from './review-state'

export { reviewIssues } from './review-state'

function levelBadgeVariant(code: LevelCode): 'default' | 'indigo' | 'success' {
  if (code === '1') return 'default'
  if (code === '2') return 'indigo'
  return 'success'
}

export function WorkspaceIssues({ issues, onFix }: { issues: LevelIssue[]; onFix: (level: LevelCode, field?: string) => void }) {
  if (!issues.length) return null
  return (
    <section className="mb-5 rounded-2xl border border-amber-200/90 bg-amber-50/75 p-4 dark:border-amber-900/60 dark:bg-amber-950/35" aria-labelledby="workspace-issues-heading" role="alert">
      <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-100">
        <WarningCircle size={20} weight="duotone" className="shrink-0 text-amber-600 dark:text-amber-400" />
        <h2 id="workspace-issues-heading" className="text-sm font-semibold">
          ตรวจข้อมูลอีก {issues.length} จุดก่อนบันทึก
        </h2>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {issues.map((issue, index) => (
          <button
            key={`${issue.levelCode}-${issue.field}-${index}`}
            type="button"
            onClick={() => onFix(issue.levelCode, issue.field)}
            className="focus-ring flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-amber-200/70 bg-card/90 px-3 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-card dark:border-amber-900/50"
          >
            <span>
              <b>{issue.field.startsWith('scope.') ? 'ข้อมูลสัปดาห์' : teachingLevels.find((level) => level.code === issue.levelCode)?.shortName}</b> - {issue.message}
            </span>
            <span className="shrink-0 font-semibold text-primary">แก้ไข</span>
          </button>
        ))}
      </div>
    </section>
  )
}

export function WorkspaceSummary({
  payload,
  images,
  activeLevel,
  onSelectLevel,
}: {
  payload: TeachingDraftPayload
  images: TeachingDraftImage[]
  activeLevel: LevelCode
  onSelectLevel: (code: LevelCode) => void
}) {
  const issues = reviewIssues(payload, images)
  const selected = selectedTeachingLevels(payload)
  const readyCount = selected.filter((item) => !issues.some((issue) => issue.levelCode === item.code)).length
  const pct = selected.length > 0 ? Math.round((readyCount / selected.length) * 100) : 0
  const radius = 24
  const circumference = 2 * Math.PI * radius
  const strokeOffset = circumference - (pct / 100) * circumference

  return (
    <div className="grid gap-3.5">
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm font-semibold text-foreground">ความพร้อมของชุดงาน</b>
        <Badge variant={issues.length ? 'warning' : 'success'}>{issues.length ? `เหลือ ${issues.length} จุด` : 'พร้อมบันทึก'}</Badge>
      </div>

      {/* Minimalist Circular Readiness Ring */}
      <div className="flex items-center gap-3.5 rounded-xl border border-border/75 bg-muted/25 p-3">
        <div className="relative grid size-14 shrink-0 place-items-center">
          <svg viewBox="0 0 60 60" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="30" cy="30" r={radius} fill="none" stroke="currentColor" strokeWidth="5.5" className="text-muted" />
            <circle
              cx="30"
              cy="30"
              r={radius}
              fill="none"
              stroke="currentColor"
              strokeWidth="5.5"
              strokeDasharray={circumference}
              strokeDashoffset={strokeOffset}
              strokeLinecap="round"
              className={issues.length === 0 ? 'text-emerald-500 transition-all duration-300' : 'text-primary transition-all duration-300'}
            />
          </svg>
          <span className="absolute text-xs font-bold tabular-nums text-foreground">
            {readyCount}/{selected.length}
          </span>
        </div>
        <div className="min-w-0">
          <b className="block text-xs font-semibold text-foreground">{issues.length === 0 ? 'พร้อมบันทึกทุกระดับแล้ว' : `เสร็จแล้ว ${readyCount} จาก ${selected.length} ระดับ`}</b>
          <small className="mt-0.5 block text-[11px] text-muted-foreground">ระบบเก็บร่างให้ทุกการเปลี่ยนแปลง</small>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3 2xl:grid-cols-1">
        {selected.map((item) => {
          const value = payload.levels[item.code]
          const counts = teachingAttendanceCounts(value)
          const count = images.filter((image) => image.level_code === item.code).length
          const levelDate = value?.date || payload.scope?.date
          const hasIssue = issues.some((issue) => issue.levelCode === item.code)
          return (
            <button
              key={item.code}
              type="button"
              onClick={() => onSelectLevel(item.code)}
              className={cn(
                'focus-ring cursor-pointer rounded-xl border p-3 text-left transition-all duration-150 active:scale-[.99]',
                activeLevel === item.code ? 'border-primary/45 bg-blue-50/70 dark:bg-blue-950/40' : 'border-border/75 bg-background/60 hover:border-primary/30 hover:bg-muted/35',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <b className="text-xs font-semibold text-foreground">{item.shortName}</b>
                {hasIssue ? (
                  <WarningCircle size={17} className="text-amber-500" weight="duotone" />
                ) : (
                  <CheckCircle size={17} className="text-emerald-600 dark:text-emerald-400" weight="fill" />
                )}
              </div>
              <p className="mt-1 truncate text-xs text-muted-foreground">{value.subject || 'ยังไม่ระบุวิชา'}</p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] tabular-nums text-muted-foreground">
                {levelDate && <span>สอน {thaiDate(levelDate)}</span>}
                <span>
                  มาเรียน {counts.present}/{counts.total} คน
                </span>
                <span>{count} รูป</span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function RecordSaveConfirmation({
  open,
  onOpenChange,
  payload,
  images,
  finalizing,
  busy,
  error,
  onConfirm,
  onReturnFocus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  payload: TeachingDraftPayload
  images: TeachingDraftImage[]
  finalizing: boolean
  busy: boolean
  error: string | null
  onConfirm: () => Promise<void>
  onReturnFocus: () => void
}) {
  const levels = teachingSaveSummary(payload, images)
  const allSameDate = levels.length > 0 && levels.every((l) => l.date === levels[0].date)
  const commonDate = levels[0]?.date || payload.scope.date

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!finalizing) onOpenChange(value)
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-xs" />
        <Dialog.Content
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            onReturnFocus()
          }}
          className="fixed left-1/2 top-1/2 z-50 max-h-[88dvh] w-[min(94vw,540px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl border border-border bg-card p-6 shadow-2xl outline-none sm:p-7"
          onEscapeKeyDown={(event) => {
            if (finalizing) event.preventDefault()
          }}
          onPointerDownOutside={(event) => {
            if (finalizing) event.preventDefault()
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <IconBadge tone="emerald" size="lg">
                <ShieldCheck size={24} weight="duotone" />
              </IconBadge>
              <div>
                <Dialog.Title className="text-lg font-bold tracking-[-0.02em] text-foreground">ยืนยันบันทึกประจำสัปดาห์</Dialog.Title>
                <Dialog.Description className="mt-1 text-xs leading-5 text-muted-foreground sm:text-sm">
                  สัปดาห์ {payload.scope.week} · ภาคเรียน {payload.scope.semester}/{payload.scope.year} · {allSameDate && commonDate ? `วันที่ ${thaiDate(commonDate)}` : 'วันที่สอนตามแต่ละระดับ'} · บันทึก {levels.length} ระดับที่เลือกเป็นบันทึกจริง
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" className="size-8 rounded-xl" disabled={finalizing} aria-label="ปิดหน้าต่างยืนยัน">
                <X size={17} />
              </Button>
            </Dialog.Close>
          </div>

          <ul className="my-5 grid gap-2.5">
            {levels.map((level) => {
              const rate = level.total > 0 ? Math.round((level.present / level.total) * 100) : 0
              return (
                <li key={level.code} className="rounded-2xl border border-border/80 bg-muted/25 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant={levelBadgeVariant(level.code)} className="font-semibold">
                        {level.name}
                      </Badge>
                      <CheckCircle size={16} weight="fill" className="text-emerald-500" aria-hidden="true" />
                    </div>
                    {level.date && <span className="text-xs font-medium text-muted-foreground">วันที่สอน {thaiDate(level.date)}</span>}
                  </div>
                  <p className="mt-2 text-xs font-semibold text-foreground sm:text-sm">
                    {level.group} · {level.subject}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs tabular-nums text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <UsersThree size={14} weight="duotone" className="text-primary" />
                      มาเรียน {level.present}/{level.total} คน {level.total > 0 ? `(${rate}%)` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <ImageSquare size={14} weight="duotone" className="text-indigo-500" />
                      {level.images} รูปกิจกรรม
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>

          {levels.some((level) => {
            const entry = payload.levels[level.code]
            return entry.attendance_mode === 'roster' && entry.attendance.length > 0 && entry.attendance_term !== `${payload.scope.semester}/${payload.scope.year}`
          }) && (
            <p role="status" className="mb-4 rounded-xl border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-xs leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              มีรายชื่อจากภาคเรียนอื่นหรือยังไม่ระบุภาคเรียน กรุณากลับไปอัปเดตรายชื่อและตรวจผู้มาเรียนให้ตรงกับภาคเรียนนี้ สถานะเช็กชื่อเดิมยังคงอยู่
            </p>
          )}

          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-blue-200/70 bg-blue-50/70 px-3.5 py-2.5 text-xs leading-5 text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            <Info size={16} weight="duotone" className="mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
            <span>บันทึกทุกระดับชั้นที่เลือกเป็นรายการจริงในครั้งเดียว และสามารถเปิดจัดหน้าเอกสาร PDF ต่อได้ทันที</span>
          </div>

          {error && (
            <p role="alert" className="mb-4 rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close asChild>
              <Button type="button" variant="outline" disabled={finalizing}>
                กลับไปแก้ไข
              </Button>
            </Dialog.Close>
            <Button type="button" disabled={finalizing || busy} onClick={() => void onConfirm()}>
              <CheckCircle size={18} weight="bold" />
              {finalizing ? 'กำลังบันทึก...' : `ยืนยันบันทึก ${levels.length} ระดับ`}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

type ReviewProps = {
  payload: TeachingDraftPayload
  previewLevel: LevelCode
  previewUrl: string | null
  previewing: boolean
  previewStale: boolean
  previewFormat: 'pdf' | 'browser'
  rendererUnavailable: boolean
  onBrowserPreview: () => Promise<void>
  onBrowserPreviewLoaded: (frame: HTMLIFrameElement, level: LevelCode, url: string) => Promise<void>
  finalizing: boolean
  busy: boolean
  onBack: () => void
  onPreviewLevel: (level: LevelCode) => void
  onPreview: () => Promise<void>
  onEditDocument: (level: LevelCode) => Promise<void>
  onSave: () => void
}

export function RecordReview({
  payload,
  previewLevel,
  previewUrl,
  previewing,
  previewStale,
  previewFormat,
  rendererUnavailable,
  onBrowserPreview,
  onBrowserPreviewLoaded,
  finalizing,
  busy,
  onBack,
  onPreviewLevel,
  onPreview,
  onEditDocument,
  onSave,
}: ReviewProps) {
  const selectedLevels = selectedTeachingLevels(payload)
  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconBadge tone="indigo" size="md">
            <FilePdf size={20} weight="duotone" />
          </IconBadge>
          <div>
            <h2 className="text-lg font-semibold text-foreground">ดูตัวอย่างเอกสาร</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">เปิดดูได้ตามต้องการ โดยบันทึกได้จากหน้ากรอกข้อมูลหรือปุ่มด้านล่าง</p>
          </div>
        </div>
        <Button type="button" variant="outline" disabled={finalizing} onClick={onBack}>
          <ArrowLeft size={17} />
          กลับไปแก้ไข
        </Button>
      </div>
      <section id="document-review" className="surface-elevated grid scroll-mt-28 gap-4 rounded-2xl border border-border/85 bg-card p-4 sm:p-5" aria-label="ตัวอย่างเอกสาร">
        <div className="flex flex-wrap gap-2">
          {selectedLevels.map((item) => (
            <Button key={item.code} type="button" size="sm" disabled={previewing || finalizing} variant={previewLevel === item.code ? 'secondary' : 'ghost'} onClick={() => onPreviewLevel(item.code)}>
              {item.shortName}
            </Button>
          ))}
          <Button type="button" size="sm" variant="outline" disabled={previewing || finalizing || busy} onClick={() => void onEditDocument(previewLevel)}>
            <NotePencil size={17} weight="duotone" />
            จัดเอกสารและรูปภาพ
          </Button>
          <Button type="button" size="sm" disabled={previewing || finalizing || busy} onClick={() => void onPreview()}>
            {previewing ? 'กำลังสร้าง...' : previewUrl && !previewStale ? 'สร้างตัวอย่างใหม่' : 'เปิดตัวอย่าง / พิมพ์ PDF'}
          </Button>
        </div>
        {rendererUnavailable && (
          <div role="status" className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>ระบบสร้าง PDF ยังไม่พร้อม ร่างยังอยู่และบันทึกข้อมูลต่อได้ หรือเปิดตัวอย่างผ่านเบราว์เซอร์</p>
            <Button type="button" variant="outline" disabled={previewing || finalizing || busy} onClick={() => void onBrowserPreview()}>
              ดูตัวอย่างผ่านเบราว์เซอร์
            </Button>
          </div>
        )}
        {previewUrl && previewStale && (
          <p role="status" className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            ตัวอย่างกำลังโหลดหรือมีข้อมูลใหม่ สร้างตัวอย่างใหม่เมื่อต้องการดูฉบับล่าสุด
          </p>
        )}
        {previewUrl ? (
          <iframe
            key={previewUrl}
            id="workspace-document-preview"
            src={appUrl(previewUrl)}
            onLoad={(event) => {
              if (previewFormat === 'browser') void onBrowserPreviewLoaded(event.currentTarget, previewLevel, previewUrl)
            }}
            title={`ตัวอย่างเอกสาร ${teachingLevels.find((item) => item.code === previewLevel)?.name}`}
            className="h-[70vh] min-h-[420px] w-full rounded-2xl border bg-white"
          />
        ) : (
          <div className="grid min-h-72 place-items-center rounded-2xl border border-dashed bg-muted/20 p-5 text-center">
            <div>
              <IconBadge tone="indigo" size="lg" className="mx-auto">
                <FilePdf size={24} weight="duotone" />
              </IconBadge>
              <b className="mt-3 block text-sm font-semibold">ยังไม่ได้สร้างตัวอย่าง PDF</b>
              <p className="mt-1 text-xs text-muted-foreground">เลือกระดับชั้นแล้วกดสร้างตัวอย่าง</p>
            </div>
          </div>
        )}
      </section>
      <div className="flex justify-end">
        <Button type="button" size="lg" disabled={finalizing || busy} onClick={onSave}>
          <CheckCircle size={19} weight="bold" />
          บันทึก {selectedLevels.length} ระดับ
        </Button>
      </div>
    </div>
  )
}
