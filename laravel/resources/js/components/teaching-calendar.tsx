import { usePage } from '@inertiajs/react'
import { CalendarDots, CheckCircle, FileXls, FileCode, UploadSimple, X } from '@phosphor-icons/react'
import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useState } from 'react'
import { teachingLevels, type LevelCode } from '@/components/teaching-workspace/types'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { appFetch, appUrl } from '@/lib/app-url'
import { cn, thaiDate } from '@/lib/utils'
import type { SharedProps } from '@/types'

type Entry = { week: number; date: string; subject: string; code: string; topic: string }
type Schedule = { entries: Entry[]; version: number; today: string }
type Scope = { level: LevelCode; year: string; semester: string }
type Props = { year: string; semester: string; level?: LevelCode; week?: string | number; manage?: boolean }

async function requestCalendar<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await appFetch(path, {
    ...init,
    headers: { Accept: 'application/json', 'X-CSRF-TOKEN': document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content || '' },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    if ([401, 419].includes(response.status)) throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่')
    throw new Error(data?.errors?.file?.[0] || data?.message || 'ติดต่อระบบปฏิทินไม่ได้ กรุณาลองใหม่')
  }
  return data
}

export function loadTeachingCalendar(scope: Scope, signal?: AbortSignal) {
  return requestCalendar<Schedule>(`/teaching-calendar?${new URLSearchParams(scope)}`, { signal })
}

export function TeachingCalendarButton(props: Props) {
  return <Dialog.Root>
    <Dialog.Trigger asChild>
      <Button type="button" size="lg" className="w-full gap-2 rounded-xl px-5 text-sm shadow-sm sm:w-auto">
        <CalendarDots weight="bold" size={21} />{props.manage ? 'จัดการปฏิทินสอน' : 'ดูปฏิทินสอน'}
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm" />
      <CalendarDialog {...props} />
    </Dialog.Portal>
  </Dialog.Root>
}

function CalendarDialog({ year, semester, level = '1', week, manage }: Props) {
  const district = usePage<SharedProps>().props.auth.user?.role === 'district'
  const [scope, setScope] = useState<Scope>({ year, semester, level })
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const selected = scope.year === year && scope.semester === semester ? Number(week) || 0 : 0
  return <Dialog.Content
    onEscapeKeyDown={e => { if (busy) e.preventDefault() }}
    onInteractOutside={e => { if (busy) e.preventDefault() }}
    className="fixed inset-x-2 top-1/2 z-50 mx-auto flex max-h-[92dvh] max-w-4xl -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-card text-foreground shadow-2xl sm:inset-x-5">
    <div className="flex items-center gap-3 border-b px-4 py-4 sm:px-6">
      <span className="rounded-xl bg-primary/10 p-2.5 text-primary"><CalendarDots size={25} weight="duotone" /></span>
      <div className="flex-1">
        <Dialog.Title className="text-lg font-semibold">ปฏิทินสอน</Dialog.Title>
        <Dialog.Description className="text-xs text-muted-foreground">{teachingLevels.find(l => l.code === scope.level)?.name} · ภาคเรียน {scope.semester}/{scope.year}</Dialog.Description>
      </div>
      <Dialog.Close asChild><Button type="button" variant="ghost" size="icon" disabled={busy} aria-label="ปิดปฏิทิน"><X size={20} /></Button></Dialog.Close>
    </div>
    <div className="overflow-y-auto overscroll-contain p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="grid w-full grid-cols-3 gap-1 rounded-xl bg-muted p-1 sm:w-auto" aria-label="ระดับชั้น" role="group">
          {teachingLevels.map(item => <button key={item.code} type="button" disabled={busy} aria-pressed={scope.level === item.code}
            onClick={() => setScope({ ...scope, level: item.code })}
            className="focus-ring cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground sm:px-6">
            {item.shortName}
          </button>)}
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
          <NativeSelect aria-label="ภาคเรียนของปฏิทิน" disabled={busy} value={scope.semester} onChange={e => setScope({ ...scope, semester: e.target.value })}>
            {['1', '2', '3'].map(s => <option key={s} value={s}>ภาคเรียน {s}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="ปีการศึกษาของปฏิทิน" disabled={busy} value={scope.year} onChange={e => setScope({ ...scope, year: e.target.value })}>
            {Array.from({ length: 100 }, (_, i) => <option key={i} value={2500 + i}>ปี {2500 + i}</option>)}
          </NativeSelect>
        </div>
      </div>
      <CalendarPanel key={JSON.stringify([scope, reload])} scope={scope} week={selected} district={district} manage={manage}
        busy={busy} setBusy={setBusy} reload={() => setReload(n => n + 1)} />
    </div>
  </Dialog.Content>
}

function CalendarPanel({ scope, week, district, manage, busy, setBusy, reload }: {
  scope: Scope; week: number; district: boolean; manage?: boolean; busy: boolean; setBusy: (busy: boolean) => void; reload: () => void
}) {
  const [calendar, setCalendar] = useState<Schedule>()
  const [preview, setPreview] = useState<{ file: File; entries: Entry[] }>()
  const [editing, setEditing] = useState(manage)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    loadTeachingCalendar(scope, controller.signal)
      .then(setCalendar).catch(e => { if (!controller.signal.aborted) setError(e instanceof TypeError ? 'โหลดปฏิทินไม่ได้ โปรดตรวจอินเทอร์เน็ตแล้วกดโหลดอีกครั้ง' : e.message) })
    return () => controller.abort()
  }, [scope])

  async function upload(file: File, mode: 'preview' | 'publish') {
    if (!calendar || busy) return
    setError('')
    setSuccess(false)
    const body = new FormData()
    for (const [key, value] of Object.entries(scope)) body.append(key, value)
    body.append('version', String(calendar.version))
    body.append('mode', mode)
    body.append('file', file)
    setBusy(true)
    try {
      const data = await requestCalendar<Pick<Schedule, 'entries' | 'version'>>('/admin/teaching-calendar', { method: 'POST', body })
      if (mode === 'preview') {
        setPreview({ file, entries: data.entries })
      } else {
        setCalendar({ ...calendar, ...data })
        setPreview(undefined)
        setEditing(false)
        setSuccess(true)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'นำเข้าไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  const level = teachingLevels.find(l => l.code === scope.level)?.shortName
  return <div className="grid min-w-0 gap-4">
    {district && calendar && <div className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">สำหรับผู้ดูแลอำเภอ</span>
        {!preview && <Button type="button" disabled={busy} variant="outline" size="sm" onClick={() => { setEditing(!editing); setError(''); setSuccess(false) }}>
          <UploadSimple size={16} />{editing ? 'ซ่อนส่วนอัปโหลด' : 'อัปโหลดปฏิทิน'}
        </Button>}
      </div>
      {editing && !preview && <>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          ดาวน์โหลดเทมเพลต
          <Button variant="outline" size="sm" asChild><a href={appUrl('/admin/teaching-calendar/template/xlsx')} download><FileXls size={18} className="text-emerald-600" />Excel</a></Button>
          <Button variant="outline" size="sm" asChild><a href={appUrl('/admin/teaching-calendar/template/json')} download><FileCode size={18} className="text-primary" />JSON</a></Button>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">แก้แถวตัวอย่างและเพิ่มได้ถึง 200 รายการต่อไฟล์ ระบุสัปดาห์ 1–20 วันที่ เช่น 01/11/2569 หรือ 2026-11-01 วิชา และหัวเรื่อง เว้นรหัสวิชาได้</p>
        <label className="grid min-w-0 gap-1.5 text-xs font-medium">เลือกไฟล์ของ {level} · ภาคเรียน {scope.semester}/{scope.year} (.xlsx หรือ .json ไม่เกิน 2 MB)
          <input type="file" accept=".json,.xlsx" disabled={busy} className="min-w-0 max-w-full rounded-lg border bg-card p-2 file:mr-3 file:cursor-pointer file:rounded-md file:bg-primary file:px-3 file:py-1.5 file:text-primary-foreground"
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void upload(file, 'preview') }} />
        </label>
      </>}
      {preview && <>
        <p className="[overflow-wrap:anywhere] text-sm font-medium">ตรวจสอบ {preview.file.name} · {preview.entries.length} รายการ</p>
        <p className="text-xs text-amber-800 dark:text-amber-300">เมื่อเผยแพร่ ครูทุกตำบลจะเห็นปฏิทิน {level} ภาคเรียน {scope.semester}/{scope.year} ชุดนี้{calendar.version > 0 && ` แทนที่ข้อมูลเดิมทั้ง ${calendar.entries.length} รายการ`}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy} onClick={() => void upload(preview.file, 'publish')}><CheckCircle size={18} />ยืนยันเผยแพร่ {level}</Button>
          <Button type="button" disabled={busy} variant="outline" onClick={() => { setPreview(undefined); setError('') }}>ยกเลิก</Button>
        </div>
      </>}
    </div>}
    {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
      {error}<Button type="button" variant="outline" size="sm" onClick={reload}>โหลดอีกครั้ง</Button>
    </div>}
    {success && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">เผยแพร่ปฏิทิน {level} เรียบร้อยแล้ว</p>}
    {(!calendar && !error || busy) && <p role="status" className="text-sm text-muted-foreground">{busy ? 'กำลังดำเนินการ…' : 'กำลังโหลดปฏิทิน…'}</p>}
    {calendar && <ScheduleTable entries={preview?.entries ?? calendar.entries} week={preview ? 0 : week} today={calendar.today} preview={!!preview} />}
  </div>
}

function ScheduleTable({ entries, week, today, preview }: { entries: Entry[]; week: number; today: string; preview: boolean }) {
  if (!entries.length) return <div className="rounded-xl border border-dashed px-4 py-10 text-center">
    <CalendarDots size={36} weight="duotone" className="mx-auto mb-2 text-primary" />
    <p className="text-sm font-semibold">ยังไม่มีปฏิทินสอนสำหรับระดับและภาคเรียนนี้</p>
    <p className="mt-1 text-xs text-muted-foreground">ลองเลือกระดับชั้นอื่น หรือติดต่อผู้ดูแลอำเภอ</p>
  </div>
  // Use Bangkok's date from the server, independent of the device time zone.
  const monday = Date.parse(today) - ((new Date(today).getUTCDay() + 6) % 7) * 86400000
  const isCurrent = (entry: Entry) => week ? entry.week === week : Date.parse(entry.date) >= monday && Date.parse(entry.date) < monday + 7 * 86400000
  const current = entries.filter(isCurrent)
  return <div className="grid min-w-0 gap-3">
    {!preview && <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
      <p className="text-xs font-semibold text-primary">{week ? `แผนการสอนสัปดาห์ที่ ${week}` : 'สัปดาห์นี้ · จันทร์–อาทิตย์'}</p>
      {!current.length && <p className="mt-1 text-sm">ไม่มีรายการสอนในสัปดาห์นี้ ดูปฏิทินทั้งภาคเรียนด้านล่าง</p>}
      {current.map((entry, i) => <div key={i} className="mt-2 text-sm [overflow-wrap:anywhere]">
        <p className="font-semibold">{!week && `สัปดาห์ที่ ${entry.week} · `}{thaiDate(entry.date)} · {entry.subject} {entry.code && `(${entry.code})`}</p>
        <p className="mt-0.5 whitespace-pre-line">{entry.topic}</p>
      </div>)}
    </div>}
    <h3 className="text-sm font-semibold">{preview ? 'ตัวอย่างก่อนเผยแพร่' : 'ปฏิทินทั้งภาคเรียน'} <span className="font-normal text-muted-foreground">· {entries.length} รายการ</span></h3>
    <table className="w-full table-fixed text-left text-sm">
      <thead className="hidden bg-muted text-xs text-muted-foreground sm:table-header-group">
        <tr><th className="w-20 rounded-l-lg p-3">สัปดาห์ที่</th><th className="w-32 p-3">วันที่สอน</th><th className="w-1/4 p-3">รายวิชา (รหัสวิชา)</th><th className="rounded-r-lg p-3">หัวเรื่อง / กิจกรรมการเรียนรู้</th></tr>
      </thead>
      <tbody className="grid gap-2 sm:table-row-group">
        {entries.map((entry, i) => <tr key={i} className={cn('grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl border p-3 align-top [overflow-wrap:anywhere] sm:table-row sm:border-x-0 sm:border-t-0', !preview && isCurrent(entry) && 'bg-primary/5')}>
          <td className="font-semibold text-primary sm:p-3"><span className="sm:hidden">สัปดาห์ที่ </span>{entry.week}</td>
          <td className="sm:p-3">{thaiDate(entry.date)}</td>
          <td className="col-span-2 font-medium sm:p-3">{entry.subject} {entry.code && <span className="text-muted-foreground">({entry.code})</span>}</td>
          <td className="col-span-2 whitespace-pre-line sm:p-3">{entry.topic}</td>
        </tr>)}
      </tbody>
    </table>
  </div>
}
