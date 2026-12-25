import { TeachingAssistantButton } from '@/components/teaching-assistant'
import { TeachingCalendarButton } from '@/components/teaching-calendar'
import { AppLink as Link } from '@/components/app-link'
import { appRouter as router } from '@/lib/app-router'
import { appFetch as fetch, appUrl } from '@/lib/app-url'
import { Head, usePage } from '@inertiajs/react'
import {
  ArrowRight,
  BookOpenText,
  Books,
  CalendarBlank,
  CalendarDots,
  CaretDown,
  CaretUp,
  CheckCircle,
  ClockCounterClockwise,
  Eye,
  FilePdf,
  Funnel,
  MagnifyingGlass,
  NotePencil,
  Plus,
  Printer,
  Trash,
  UsersThree,
  X,
} from '@phosphor-icons/react'
import { FormEvent, Fragment, useEffect, useMemo, useState } from 'react'
import { AppShell } from '@/components/app-shell'
import { DeleteDraftButton } from '@/components/delete-draft-button'
import { AcademicTermNotice, type ActiveAcademicTerm } from '@/components/academic-term-notice'
import { WeeklyPhotos, WeeklyRecordWord } from '@/components/dashboard/weekly-photos'
import { DashboardCharts, type DashboardChartDraft } from '@/components/dashboard/dashboard-charts'
import { FlashMessages } from '@/components/flash-messages'
import { ExportPanel } from '@/components/export-panel'
import { FormField } from '@/components/form-field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { IconBadge, type IconBadgeProps } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { cn, number, thaiDate } from '@/lib/utils'
import { groupRecordsByWeek, toRecordArray, weeklyExportQuery, type WeekGroup } from '@/lib/dashboard-records'
import type { Paginated, RecordRow, SharedProps, Tambon } from '@/types'
import type { LevelCode, TeachingDraftPayload } from '@/components/teaching-workspace/types'
import { selectedTeachingLevels } from '@/components/teaching-workspace/types'
import { teachingLevelReady } from '@/components/teaching-workspace/review-state'

type DraftSummary = {
  id: string
  lock_version: number
  last_saved_at: string | null
  payload?: TeachingDraftPayload
  scope?: TeachingDraftPayload['scope']
  progress?: { completed_levels: number; total_levels: number }
  active_level_code?: LevelCode
  images_count?: number
}
type Props = {
  records: Paginated<RecordRow>
  summary: { record_count: number; week_count: number; total_students: number; total_present: number; unique_present_students: number }
  availableWeeks: number[]
  tambonOptions: Tambon[]
  filters: Partial<Record<'year' | 'semester' | 'week' | 'tambon' | 'search' | 'scope', string>>
  weeklyDefaults: { year: string; semester: string; date: string }
  drafts?: DraftSummary[]
  activeTerm: ActiveAcademicTerm
  olderRecordCount: number
}

function levelBadgeVariant(level?: string | null): 'default' | 'indigo' | 'success' | 'secondary' {
  if (level === 'ประถมศึกษา') return 'default'
  if (level === 'มัธยมศึกษาตอนต้น') return 'indigo'
  if (level === 'มัธยมศึกษาตอนปลาย') return 'success'
  return 'secondary'
}

function shortLevelLabel(level?: string | null): string {
  if (level === 'ประถมศึกษา') return 'ประถม'
  if (level === 'มัธยมศึกษาตอนต้น') return 'ม.ต้น'
  if (level === 'มัธยมศึกษาตอนปลาย') return 'ม.ปลาย'
  return level || '-'
}

function Metric({
  label,
  value,
  unit,
  icon: Icon,
  tone = 'blue',
  emphasized = false,
  detail,
  progress,
}: {
  label: string
  value: string
  unit: string
  icon: React.ElementType
  tone?: IconBadgeProps['tone']
  emphasized?: boolean
  detail?: string
  progress?: number
}) {
  return (
    <article
      className={cn(
        'surface-elevated min-w-0 rounded-2xl border bg-card p-3.5 transition-all duration-150 sm:p-4',
        emphasized ? 'border-blue-200/90 ring-1 ring-blue-100/80 dark:border-blue-800/70 dark:ring-blue-950/70' : 'border-border/85',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 wrap-anywhere text-[11.5px] font-medium text-muted-foreground sm:text-xs">{label}</span>
        <IconBadge tone={tone} size="sm">
          <Icon size={15} weight="duotone" />
        </IconBadge>
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-1 sm:mt-3 sm:gap-1.5">
        <strong className={cn('text-xl font-bold tracking-tight tabular-nums sm:text-2xl', emphasized ? 'text-primary' : 'text-foreground')}>
          {value}
        </strong>
        <span className="text-[11px] font-normal text-muted-foreground sm:text-xs">{unit}</span>
      </div>
      {typeof progress === 'number' ? (
        <div className="mt-2.5 space-y-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
          </div>
          {detail && <p className="wrap-anywhere text-[10.5px] text-muted-foreground">{detail}</p>}
        </div>
      ) : detail ? (
        <p className="mt-1.5 wrap-anywhere text-[10.5px] text-muted-foreground">{detail}</p>
      ) : (
        <div className="mt-1.5 h-3.5" aria-hidden="true" />
      )}
    </article>
  )
}

function completedDraftLevels(payload?: TeachingDraftPayload | null) {
  if (!payload || !payload.levels || typeof payload.levels !== 'object') return 0
  try {
    return selectedTeachingLevels(payload).filter(({ code }) => {
      const level = payload.levels?.[code]
      return level ? teachingLevelReady(level) : false
    }).length
  } catch {
    return 0
  }
}

function draftProgress(draft: DraftSummary) {
  let completed = 0
  try {
    completed = draft.progress?.completed_levels ?? (draft.payload ? completedDraftLevels(draft.payload) : 0)
  } catch {
    completed = 0
  }
  let totalLevels = 3
  try {
    totalLevels = draft.progress?.total_levels || (draft.payload ? selectedTeachingLevels(draft.payload).length : 3) || 3
  } catch {
    totalLevels = 3
  }
  return { completed, totalLevels }
}

function DraftWorkList({ drafts }: { drafts?: Props['drafts'] }) {
  const [items, setItems] = useState<DraftSummary[]>(drafts || [])

  useEffect(() => {
    if (drafts !== undefined) {
      setItems(drafts)
      return
    }
    const controller = new AbortController()
    void fetch('/teaching-drafts', { headers: { Accept: 'application/json' }, signal: controller.signal })
      .then(async (response) => ({ response, envelope: (await response.json()) as { data?: { drafts?: DraftSummary[] } } }))
      .then(({ response, envelope }) => {
        if (response.ok && envelope.data?.drafts) setItems(envelope.data.drafts)
      })
      .catch(() => undefined)
    return () => controller.abort()
  }, [drafts])

  if (!items.length) return null
  const refreshDrafts = () => router.reload({ only: ['drafts'] })

  return (
    <section className="surface-elevated mb-5 rounded-2xl border border-border/85 bg-card p-4" aria-labelledby="draft-work-heading">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <IconBadge tone="amber" size="sm">
            <ClockCounterClockwise size={16} weight="duotone" />
          </IconBadge>
          <div>
            <h2 id="draft-work-heading" className="text-[13px] font-semibold text-foreground">
              งานที่ทำค้างไว้
            </h2>
            <p className="text-[11px] text-muted-foreground">ร่างบันทึกบนเซิร์ฟเวอร์ กลับมาทำต่อจากอุปกรณ์เครื่องเดิมหรือเครื่องอื่นได้</p>
          </div>
        </div>
        <Badge variant="warning" className="self-start sm:self-auto">
          {items.length} ฉบับร่าง
        </Badge>
      </div>
      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {items.slice(0, 6).map((draft) => {
          const scope = draft.scope || draft.payload?.scope || { tambon: '', year: '', semester: '', week: '', date: '' }
          const { completed, totalLevels } = draftProgress(draft)
          return (
            <article key={draft.id} className="flex flex-col rounded-xl border border-border/80 bg-background/70 p-3 transition-colors hover:border-primary/30">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <b className="text-xs font-semibold text-foreground">สัปดาห์ {scope.week || 'ยังไม่เลือก'}</b>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    ปี {scope.year} · ภาคเรียน {scope.semester}
                  </p>
                </div>
                <Badge variant={completed === totalLevels ? 'success' : 'warning'}>
                  {completed}/{totalLevels} ระดับ
                </Badge>
              </div>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-label={`ทำเสร็จ ${completed} จาก ${totalLevels} ระดับ`}>
                <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${(completed / totalLevels) * 100}%` }} />
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
                <span>{scope.date || 'ยังไม่เลือกวันที่'}</span>
                <span>{draft.images_count || 0} รูป</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <Button asChild variant="outline" size="xs" className="flex-1">
                  <Link href={`/records/create?draft=${encodeURIComponent(draft.id)}`}>
                    ทำต่อจากร่างนี้
                    <ArrowRight size={12} weight="bold" />
                  </Link>
                </Button>
                <DeleteDraftButton
                  draft={{ ...draft, scope }}
                  onRefresh={refreshDrafts}
                  onDeleted={(id) => {
                    setItems((current) => current.filter((item) => item.id !== id))
                    refreshDrafts()
                  }}
                />
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function Filters({ filters, weeks, tambons, district, current }: { filters: Props['filters']; weeks: number[]; tambons: Tambon[]; district: boolean; current: ActiveAcademicTerm }) {
  const [data, setData] = useState({ year: filters.year || '', semester: filters.semester || '', week: filters.week || '', tambon: filters.tambon || '', search: filters.search || '', scope: filters.scope || 'current' })
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(
    () => setData({ year: filters.year || '', semester: filters.semester || '', week: filters.week || '', tambon: filters.tambon || '', search: filters.search || '', scope: filters.scope || 'current' }),
    [filters.year, filters.semester, filters.week, filters.tambon, filters.search, filters.scope],
  )

  const activeCount = useMemo(() => {
    let count = 0
    if (data.scope !== 'current') count++
    if (data.year && data.scope !== 'current') count++
    if (data.semester && data.scope !== 'current') count++
    if (data.week) count++
    if (data.tambon) count++
    if (data.search) count++
    return count
  }, [data])

  const hasAnyFilter = Object.values(data).some(Boolean)
  const apply = (event: FormEvent) => {
    event.preventDefault()
    router.get('/', data, { preserveState: true, replace: true })
  }
  const reset = () => {
    router.get('/')
  }

  return (
    <div className="rounded-xl border border-border/75 bg-muted/30 p-3">
      <div className="flex items-center justify-between sm:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="flex items-center gap-1.5 text-xs font-semibold text-foreground focus-visible:outline-none"
          aria-expanded={mobileOpen}
        >
          <Funnel size={14} className="text-primary" weight="duotone" />
          <span>ตัวกรองข้อมูล</span>
          {activeCount > 0 && (
            <Badge variant="default" className="px-1.5 py-0 text-[10px]">
              {activeCount} ตัวกรอง
            </Badge>
          )}
        </button>
        <Button type="button" variant="ghost" size="xs" className="text-muted-foreground hover:text-foreground" onClick={() => setMobileOpen((prev) => !prev)}>
          {mobileOpen ? (
            <span className="flex items-center gap-1">
              ซ่อน <CaretUp size={12} />
            </span>
          ) : (
            <span className="flex items-center gap-1">
              เปิดตัวกรอง <CaretDown size={12} />
            </span>
          )}
        </Button>
      </div>

      <form onSubmit={apply} className={cn('pt-2.5 sm:pt-0', !mobileOpen && 'hidden sm:block')}>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          <FormField label="ช่วงข้อมูล">
            <NativeSelect
              value={data.scope}
              onChange={(event) => {
                const scope = event.target.value
                setData({
                  ...data,
                  scope,
                  ...(scope === 'current' ? { year: current.year, semester: current.semester } : scope === 'all' ? { year: '', semester: '' } : {}),
                })
              }}
            >
              <option value="current">ภาคเรียนปัจจุบัน</option>
              <option value="selected">เลือกปี / ภาคเรียน</option>
              <option value="all">ทุกภาคเรียน</option>
            </NativeSelect>
          </FormField>

          <FormField label="ปีการศึกษา">
            <Input
              inputMode="numeric"
              disabled={data.scope === 'all'}
              value={data.year}
              onChange={(event) => setData({ ...data, year: event.target.value, scope: 'selected' })}
              placeholder="เช่น 2569"
            />
          </FormField>

          <FormField label="ภาคเรียน">
            <NativeSelect
              value={data.semester}
              disabled={data.scope === 'all'}
              onChange={(event) => setData({ ...data, semester: event.target.value, scope: 'selected' })}
            >
              <option value="">ทุกภาคเรียน</option>
              {['1', '2', '3'].map((term) => (
                <option key={term} value={term}>
                  ภาคเรียน {term}
                </option>
              ))}
            </NativeSelect>
          </FormField>

          <FormField label="สัปดาห์">
            <NativeSelect value={data.week} onChange={(event) => setData({ ...data, week: event.target.value })}>
              <option value="">ทุกสัปดาห์</option>
              {weeks.map((week) => (
                <option key={week} value={week}>
                  สัปดาห์ {week}
                </option>
              ))}
            </NativeSelect>
          </FormField>

          {district && (
            <FormField label="ตำบล">
              <NativeSelect value={data.tambon} onChange={(event) => setData({ ...data, tambon: event.target.value })}>
                <option value="">ทุกตำบล</option>
                {tambons.map((tambon) => (
                  <option key={tambon.id} value={tambon.id}>
                    {tambon.name}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
          )}

          <FormField label="ค้นหารายวิชา" className={district ? 'sm:col-span-2 md:col-span-1 xl:col-span-1' : 'sm:col-span-2 md:col-span-2 xl:col-span-2'}>
            <div className="relative">
              <MagnifyingGlass size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={data.search} onChange={(event) => setData({ ...data, search: event.target.value })} className="pl-8" placeholder="ชื่อหรือรหัสวิชา" />
            </div>
          </FormField>
        </div>

        <div className="mt-2.5 flex items-center justify-end gap-1.5 border-t border-border/60 pt-2.5">
          {hasAnyFilter && (
            <Button type="button" variant="ghost" size="sm" onClick={reset} className="text-muted-foreground hover:text-foreground">
              <X size={13} />
              ล้างค่า
            </Button>
          )}
          <Button type="submit" size="sm" className="px-3.5 font-semibold">
            <MagnifyingGlass size={13} weight="bold" />
            ค้นหา
          </Button>
        </div>
      </form>
    </div>
  )
}

function AddGroupRecord({ group }: { group: WeekGroup }) {
  if (group.week < 1 || group.week > 20 || !/^25\d{2}$/.test(group.year) || !['1', '2', '3'].includes(group.semester)) return null
  const query = new URLSearchParams({ year: group.year, semester: group.semester, week: String(group.week), tambon: group.tambon })
  const level = group.records[0]?.level
  if (level && group.records.every((record) => record.level === level)) query.set('level', level)

  return (
    <Button asChild variant="outline" size="xs">
      <Link href={`/records/create?${query}`}>
        <Plus size={12} weight="bold" />
        เพิ่มบันทึกกลุ่มในสัปดาห์นี้
      </Link>
    </Button>
  )
}

function RecordsList({ records }: { records?: Paginated<RecordRow> | null }) {
  const { auth } = usePage<SharedProps>().props
  const district = auth?.user?.role === 'district'
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({})

  const recordList = useMemo(() => toRecordArray(records?.data), [records?.data])
  const groups = useMemo(() => groupRecordsByWeek(recordList), [recordList])

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const allExpanded = groups.length > 0 && groups.every((g) => expandedKeys[g.key])
  const toggleAll = () => {
    if (allExpanded) {
      setExpandedKeys({})
    } else {
      const next: Record<string, boolean> = {}
      for (const g of groups) next[g.key] = true
      setExpandedKeys(next)
    }
  }

  const handleDelete = (record: RecordRow) => {
    const label = record.subject ? `"${record.subject}" (สัปดาห์ที่ ${record.week})` : `สัปดาห์ที่ ${record.week}`
    if (!window.confirm(`ยืนยันการลบบันทึกหลังสอน ${label}?\n\nข้อมูลการสอน การเข้าเรียน และรูปภาพของบันทึกนี้จะถูกลบออกทั้งหมด`)) {
      return
    }
    setDeletingId(record.id)
    router.delete(`/records/${record.id}`, {
      preserveScroll: true,
      onFinish: () => setDeletingId(null),
    })
  }

  if (!recordList.length) {
    return (
      <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-border bg-muted/20 px-6 text-center">
        <div>
          <IconBadge tone="blue" size="md" className="mx-auto">
            <Books size={20} weight="duotone" />
          </IconBadge>
          <b className="mt-2.5 block text-xs font-semibold text-foreground sm:text-sm">ไม่พบรายการบันทึก</b>
          <p className="mt-0.5 text-[11px] text-muted-foreground">เปลี่ยนตัวกรองหรือสร้างบันทึกรายสัปดาห์ใหม่</p>
          <Button asChild size="sm" className="mt-3.5">
            <Link href="/records/create">
              <Plus size={14} weight="bold" />
              สร้างบันทึกใหม่
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
        <div>
          แสดงรายการรายสัปดาห์: <b className="font-semibold text-foreground">{groups.length}</b> สัปดาห์ (รวม <b className="font-semibold text-foreground">{recordList.length}</b> บันทึก)
        </div>
        <Button type="button" variant="ghost" size="xs" className="gap-1 text-muted-foreground hover:text-foreground" onClick={toggleAll}>
          {allExpanded ? (
            <>
              <CaretUp size={13} /> หุบระดับชั้นทั้งหมด
            </>
          ) : (
            <>
              <CaretDown size={13} /> คลี่ดูระดับชั้นทั้งหมด
            </>
          )}
        </Button>
      </div>

      {/* Weekly records on desktop */}
      <div className="hidden overflow-x-auto rounded-2xl border border-border/80 bg-card lg:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border/80 bg-muted/40 text-[11px] font-semibold text-muted-foreground">
              <th className="whitespace-nowrap px-2 py-2.5 xl:px-3.5">สัปดาห์</th>
              <th className="whitespace-nowrap px-2 py-2.5 xl:px-3">วันที่สอน</th>
              <th className="hidden whitespace-nowrap px-2 py-2.5 2xl:table-cell xl:px-3">ปี / ภาค</th>
              <th className="hidden whitespace-nowrap px-2 py-2.5 xl:table-cell xl:px-3">ตำบล</th>
              <th className="whitespace-nowrap px-2 py-2.5 xl:px-3">ระดับชั้น</th>
              <th className="whitespace-nowrap px-2 py-2.5 xl:px-3">การเข้าเรียน</th>
              <th className="whitespace-nowrap px-2 py-2.5 xl:px-3">รูปภาพ</th>
              <th className="whitespace-nowrap px-2 py-2.5 text-right xl:px-3.5">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {groups.map((group) => {
              const isExpanded = !!expandedKeys[group.key]
              const groupRate = group.totalStudents > 0 ? Math.min(100, Math.round((group.totalPresent / group.totalStudents) * 100)) : 0
              return (
                <Fragment key={group.key}>
                  <tr className="cursor-pointer transition-colors hover:bg-muted/35" onClick={() => toggleExpand(group.key)}>
                    <td className="whitespace-nowrap px-2 py-2.5 xl:px-3.5">
                      <Badge variant="default" className="font-semibold">
                        {`สัปดาห์ ${group.week}`}
                      </Badge>
                      <small className="mt-0.5 block text-[10px] tabular-nums text-muted-foreground 2xl:hidden">
                        ภาค {group.semester}/{group.year}
                      </small>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-[11.5px] font-medium tabular-nums text-foreground xl:px-3">
                      {group.date ? thaiDate(group.date) : '-'}
                      <small className="block max-w-20 truncate text-[10px] text-muted-foreground xl:hidden" title={group.tambonName}>{group.tambonName}</small>
                    </td>
                    <td className="hidden whitespace-nowrap px-2 py-2.5 2xl:table-cell xl:px-3">
                      <b className="text-[11.5px] font-semibold tabular-nums text-foreground">{group.year}</b>
                      <small className="block text-[10px] text-muted-foreground">ภาคเรียน {group.semester}</small>
                    </td>
                    <td className="hidden max-w-[110px] truncate xl:table-cell px-2 py-2.5 text-[11.5px] font-medium text-foreground xl:max-w-[150px] xl:px-3" title={group.tambonName}>
                      {group.tambonName}
                    </td>
                    <td className="px-2 py-2.5 xl:px-3">
                      <div className="flex flex-wrap items-center gap-1">
                        {[...new Set(group.records.map((record) => record.level || '-'))].map((level) => (
                          <Badge key={level} variant={levelBadgeVariant(level)} title={level} className="px-2 py-0.5 text-[10.5px]">
                            {shortLevelLabel(level)}
                          </Badge>
                        ))}
                        <span className="text-[10.5px] tabular-nums text-muted-foreground">({group.records.length})</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 xl:px-3">
                      <div className="flex items-center gap-2">
                        <div className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-muted 2xl:block 2xl:w-16" aria-hidden="true">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${groupRate}%` }} />
                        </div>
                        <span className="text-[11.5px] font-semibold tabular-nums text-foreground">
                          {number(group.totalPresent)}/{number(group.totalStudents)}
                          <span className="ml-1 font-normal text-muted-foreground">({groupRate}%)</span>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-[11.5px] text-muted-foreground xl:px-3">
                      <WeeklyPhotos group={group} />
                    </td>
                    <td className="whitespace-nowrap px-2 py-2.5 text-right xl:px-3.5">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          asChild
                          variant="outline"
                          size="xs"
                          onClick={(e) => e.stopPropagation()}
                          title={`พิมพ์ PDF สัปดาห์ที่ ${group.week}`}
                        >
                          <Link
                            href={appUrl(`/exports/browser-print?scope=week&${weeklyExportQuery(group)}`)}
                            rel="noopener"
                          >
                            <FilePdf size={14} weight="duotone" className="text-indigo-600 dark:text-indigo-400" />
                            <span className="hidden 2xl:inline">PDF สัปดาห์นี้</span>
                            <span className="2xl:hidden">PDF</span>
                          </Link>
                        </Button>
                        <WeeklyRecordWord group={group} />
                        <Button
                          type="button"
                          variant={isExpanded ? 'secondary' : 'outline'}
                          size="xs"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleExpand(group.key)
                          }}
                        >
                          {isExpanded ? (
                            <>
                              <CaretUp size={12} /> ซ่อน
                            </>
                          ) : (
                            <>
                              <CaretDown size={12} /> ดู ({group.records.length})
                            </>
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-muted/25">
                      <td colSpan={8} className="p-2.5 sm:p-3">
                        <div className="rounded-xl border border-border/80 bg-card p-3">
                          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge variant="default">สัปดาห์ที่ {group.week}</Badge>
                              <span className="text-xs font-semibold text-foreground">รายการบันทึก ({group.records.length})</span>
                            </div>
                            <AddGroupRecord group={group} />
                          </div>
                          <div className="overflow-hidden rounded-xl border border-border/80 bg-background/60">
                            <table className="w-full border-collapse text-left text-xs">
                              <thead>
                                <tr className="border-b border-border/75 bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                                  <th className="whitespace-nowrap px-3 py-2">ระดับชั้น</th>
                                  <th className="px-3 py-2">รายวิชา</th>
                                  <th className="whitespace-nowrap px-2.5 py-2">เข้าเรียน</th>
                                  <th className="whitespace-nowrap px-2.5 py-2">รูป</th>
                                  <th className="whitespace-nowrap px-3 py-2 text-right font-medium">
                                    <span className="sr-only">จัดการ</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {group.records.map((record) => {
                                  const canDelete = district || (record.tambon && record.tambon === auth?.user?.tambon)
                                  return (
                                    <tr key={record.id} className="transition-colors hover:bg-muted/35">
                                      <td className="whitespace-nowrap px-3 py-2.5">
                                        <Badge variant={levelBadgeVariant(record.level)} title={record.level || '-'}>
                                          {shortLevelLabel(record.level)}
                                        </Badge>
                                      </td>
                                      <td className="min-w-0 max-w-[210px] px-3 py-2.5 xl:max-w-[280px]">
                                        <b className="block truncate text-xs font-semibold text-foreground" title={record.subject}>
                                          {record.subject}
                                        </b>
                                        <small className="block truncate text-[10.5px] text-muted-foreground">
                                          {[record.subject_code || 'ไม่ระบุรหัสวิชา', record.class_name || record.class_group_code].filter(Boolean).join(' · ')}
                                        </small>
                                      </td>
                                      <td className="whitespace-nowrap px-2.5 py-2.5 text-[11.5px] tabular-nums">
                                        <b className="font-semibold text-foreground">
                                          {number(record.present)}/{number(record.total)}
                                        </b>
                                      </td>
                                      <td className="whitespace-nowrap px-2.5 py-2.5 text-[11.5px] tabular-nums text-muted-foreground">{record.images_count || 0}</td>
                                      <td className="whitespace-nowrap px-3 py-2.5 text-right">
                                        <div className="inline-flex items-center justify-end gap-1">
                                          <Button asChild variant="outline" size="xs" className="size-7 px-0 text-muted-foreground hover:text-primary" title="ดูรายละเอียดบันทึก">
                                            <Link href={`/records/${record.id}`}>
                                              <Eye size={14} weight="duotone" />
                                              <span className="sr-only">ดูรายละเอียด</span>
                                            </Link>
                                          </Button>

                                          <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                            className="border-indigo-200/80 bg-indigo-50/70 font-semibold text-indigo-700 hover:bg-indigo-100/80 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-300"
                                            title={`พิมพ์ PDF ${record.level || ''}`}
                                          >
                                            <a href={appUrl(`/records/${record.id}/browser-print`)} rel="noopener">
                                              <FilePdf size={13} weight="duotone" />
                                              <span className="hidden xl:inline">พิมพ์ PDF</span>
                                              <span className="xl:hidden">PDF</span>
                                            </a>
                                          </Button>

                                          <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                            className="border-blue-200/80 bg-blue-50/70 font-semibold text-blue-700 hover:bg-blue-100/80 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-300"
                                            title="จัดเอกสารก่อนพิมพ์"
                                          >
                                            <Link href={`/records/${record.id}/document`}>
                                              <Printer size={13} weight="duotone" />
                                              <span className="hidden xl:inline">จัดเอกสาร</span>
                                              <span className="xl:hidden">เอกสาร</span>
                                            </Link>
                                          </Button>

                                          <Button
                                            asChild
                                            variant="outline"
                                            size="xs"
                                            className="border-emerald-200/80 bg-emerald-50/70 font-semibold text-emerald-700 hover:bg-emerald-100/80 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                                            title="แก้ไขบันทึก"
                                          >
                                            <Link href={`/records/${record.id}/edit`}>
                                              <NotePencil size={13} weight="duotone" />
                                              แก้ไข
                                            </Link>
                                          </Button>

                                          {canDelete && (
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="xs"
                                              className="border-rose-200/80 bg-rose-50/70 font-semibold text-rose-700 hover:bg-rose-100/80 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300"
                                              disabled={deletingId === record.id}
                                              onClick={(e) => {
                                                e.stopPropagation()
                                                handleDelete(record)
                                              }}
                                              title="ลบบันทึกหลังสอน"
                                            >
                                              <Trash size={13} weight="duotone" />
                                              ลบ
                                            </Button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile & Tablet Card List with Level Accordion — Zero horizontal scroll */}
      <div className="grid grid-cols-1 gap-2.5 lg:hidden">
        {groups.map((group) => {
          const isExpanded = !!expandedKeys[group.key]
          const groupRate = group.totalStudents > 0 ? Math.min(100, Math.round((group.totalPresent / group.totalStudents) * 100)) : 0
          return (
            <article key={group.key} className="surface-elevated min-w-0 rounded-2xl border border-border/85 bg-card p-3.5">
              <div className="flex cursor-pointer items-start justify-between gap-2.5" onClick={() => toggleExpand(group.key)}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="default" className="font-semibold">
                      {`สัปดาห์ ${group.week}`}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">
                      ปี {group.year} · ภาค {group.semester}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11.5px] font-medium text-muted-foreground">
                    {group.tambonName} {group.date ? `· ${thaiDate(group.date)}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant={isExpanded ? 'secondary' : 'outline'}
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleExpand(group.key)
                    }}
                  >
                    {isExpanded ? <CaretUp size={12} /> : <CaretDown size={12} />}
                    {isExpanded ? 'ซ่อน' : `ดู (${group.records.length})`}
                  </Button>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1">
                {group.records.map((r) => (
                  <Badge key={r.id} variant={levelBadgeVariant(r.level)} title={r.level}>
                    {shortLevelLabel(r.level)}
                  </Badge>
                ))}
              </div>

              <div className="mt-2 text-[11px] text-muted-foreground">
                มาเรียน{' '}
                <b className="font-semibold tabular-nums text-foreground">
                  {number(group.totalPresent)}/{number(group.totalStudents)} ({groupRate}%)
                </b>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                <WeeklyPhotos group={group} />
                <div className="ml-auto flex items-center gap-1">
                  <Button asChild variant="outline" size="xs" onClick={(e) => e.stopPropagation()} title={`พิมพ์ PDF สัปดาห์ที่ ${group.week}`}>
                    <Link
                      href={appUrl(`/exports/browser-print?scope=week&${weeklyExportQuery(group)}`)}
                      rel="noopener"
                    >
                      <FilePdf size={13} weight="duotone" className="text-indigo-600 dark:text-indigo-400" />
                      PDF
                    </Link>
                  </Button>
                  <WeeklyRecordWord group={group} />
                </div>
              </div>

              {isExpanded && (
                <div className="mt-3 space-y-2 border-t border-border/60 pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-[11px] font-semibold text-muted-foreground">รายการบันทึก ({group.records.length})</h4>
                    <AddGroupRecord group={group} />
                  </div>
                  {group.records.map((record) => {
                    const canDelete = district || (record.tambon && record.tambon === auth?.user?.tambon)
                    return (
                      <div key={record.id} className="rounded-xl border border-border/80 bg-muted/20 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Badge variant={levelBadgeVariant(record.level)} className="mb-1" title={record.level}>
                              {shortLevelLabel(record.level)}
                            </Badge>
                            <b className="block truncate text-xs font-semibold text-foreground">{record.subject}</b>
                            <small className="block truncate text-[11px] text-muted-foreground">
                              {[record.subject_code || 'ไม่ระบุรหัสวิชา', record.class_name || record.class_group_code].filter(Boolean).join(' · ')}
                            </small>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                          <span>
                            มาเรียน:{' '}
                            <b className="font-semibold tabular-nums text-foreground">
                              {number(record.present)}/{number(record.total)} คน
                            </b>
                          </span>
                          <span>
                            รูปภาพ: <b className="font-semibold tabular-nums text-foreground">{record.images_count || 0} รูป</b>
                          </span>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-border/60 pt-2">
                          <Button asChild variant="outline" size="xs" className="size-7 px-0 text-muted-foreground hover:text-primary" title="ดูรายละเอียดบันทึก">
                            <Link href={`/records/${record.id}`}>
                              <Eye size={14} weight="duotone" />
                              <span className="sr-only">ดูรายละเอียด</span>
                            </Link>
                          </Button>

                          <Button
                            asChild
                            variant="outline"
                            size="xs"
                            className="flex-1 border-indigo-200/80 bg-indigo-50/70 font-semibold text-indigo-700 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-300"
                          >
                            <a href={appUrl(`/records/${record.id}/browser-print`)} rel="noopener">
                              <FilePdf size={13} weight="duotone" />
                              พิมพ์ PDF
                            </a>
                          </Button>

                          <Button
                            asChild
                            variant="outline"
                            size="xs"
                            className="flex-1 border-blue-200/80 bg-blue-50/70 font-semibold text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-300"
                          >
                            <Link href={`/records/${record.id}/document`}>
                              <Printer size={13} weight="duotone" />
                              จัดเอกสาร
                            </Link>
                          </Button>

                          <Button
                            asChild
                            variant="outline"
                            size="xs"
                            className="border-emerald-200/80 bg-emerald-50/70 font-semibold text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                          >
                            <Link href={`/records/${record.id}/edit`}>
                              <NotePencil size={13} weight="duotone" />
                              แก้ไข
                            </Link>
                          </Button>

                          {canDelete && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              className="border-rose-200/80 bg-rose-50/70 font-semibold text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300"
                              disabled={deletingId === record.id}
                              onClick={() => handleDelete(record)}
                              title="ลบบันทึกหลังสอน"
                            >
                              <Trash size={13} weight="duotone" />
                              ลบ
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </article>
          )
        })}
      </div>

      {Boolean(records?.last_page && records.last_page > 1 && Array.isArray(records?.links)) && (
        <nav className="mt-4 flex flex-wrap justify-center gap-1" aria-label="แบ่งหน้า">
          {records!.links.map((link, index) =>
            link.url ? (
              <Button key={index} asChild variant={link.active ? 'default' : 'outline'} size="xs" className="min-w-8">
                <Link href={link.url} preserveScroll dangerouslySetInnerHTML={{ __html: link.label }} />
              </Button>
            ) : (
              <Button key={index} variant="outline" size="xs" disabled className="min-w-8" dangerouslySetInnerHTML={{ __html: link.label }} />
            ),
          )}
        </nav>
      )}
    </>
  )
}

export default function Dashboard(props: Props) {
  const { auth } = usePage<SharedProps>().props
  const district = auth?.user?.role === 'district'
  const summary = props.summary || {
    record_count: 0,
    week_count: 0,
    total_students: 0,
    total_present: 0,
    unique_present_students: 0,
  }
  const totalStudents = Number(summary.total_students) || 0
  const totalPresent = Number(summary.total_present) || 0
  const rate = totalStudents > 0 ? (totalPresent / totalStudents) * 100 : 0
  const totalRecords = Number(props.records?.total) || 0
  const recordList = useMemo(() => toRecordArray(props.records?.data), [props.records?.data])

  const featuredDraft = useMemo<DashboardChartDraft | null>(() => {
    const first = props.drafts?.[0]
    if (!first) return null
    const scope = first.scope || first.payload?.scope
    const { completed, totalLevels } = draftProgress(first)
    return {
      id: first.id,
      week: scope?.week || 'ใหม่',
      completed,
      total: totalLevels,
    }
  }, [props.drafts])

  const { year, semester, scope } = props.filters
  const viewingTerm = scope === 'all' ? 'ทุกภาคเรียน'
    : semester && year ? `${semester}/${year}`
    : year ? `ปี ${year}` : semester ? `ภาคเรียน ${semester}` : props.activeTerm?.term

  return (
    <AppShell>
      <Head title="ภาพรวม" />
      <div className="mb-4 flex flex-col gap-2 sm:mb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold tracking-[-0.025em] text-foreground sm:text-xl">ภาพรวมบันทึกหลังการสอน</h1>
            {viewingTerm && (
              <Badge variant="default" className="gap-1 px-2.5 py-0.5 font-semibold">
                <CalendarBlank size={12} weight="bold" />
                กำลังดู {viewingTerm}
              </Badge>
            )}
            {props.activeTerm?.term && props.activeTerm.term !== viewingTerm && (
              <span className="text-xs text-muted-foreground">ภาคปัจจุบัน {props.activeTerm.term}</span>
            )}
            {props.activeTerm?.source === 'sdl' && (
              <Badge variant="success" className="gap-1 px-2 py-0.5 font-medium">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                SDL เชื่อมต่อแล้ว
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">ติดตามรายการ ตรวจสอบการเข้าเรียน และส่งออกเอกสาร</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <TeachingCalendarButton year={props.filters.year || props.activeTerm.year} semester={props.filters.semester || props.activeTerm.semester} week={props.filters.week} />
          <TeachingAssistantButton />
        </div>
      </div>

      <FlashMessages />

      <section className="mb-5 grid grid-cols-2 gap-3 max-[22rem]:grid-cols-1 lg:grid-cols-4" aria-label="สรุปข้อมูล">
        <Metric label="รายการที่แสดง" value={number(summary.record_count)} unit="บันทึก" icon={BookOpenText} tone="blue" detail="รายการตามตัวกรองปัจจุบัน" />
        <Metric label="จำนวนสัปดาห์" value={number(summary.week_count)} unit="สัปดาห์" icon={CalendarDots} tone="indigo" detail="สัปดาห์ที่มีการบันทึก" />
        <Metric
          label="ผู้มาเรียน (ไม่ซ้ำ)"
          value={number(summary.unique_present_students)}
          unit="คน"
          icon={UsersThree}
          tone="teal"
          detail="นับรหัสผู้เรียนคนละ 1 ครั้ง"
        />
        <Metric
          emphasized
          label="อัตรามาเรียนเฉลี่ย"
          value={`${rate.toFixed(1)}%`}
          unit="ของยอดรวม"
          icon={CheckCircle}
          tone="emerald"
          progress={rate}
          detail={`มาเรียน ${number(totalPresent)} จาก ${number(totalStudents)} คน-ครั้ง`}
        />
      </section>

      <DashboardCharts records={recordList} featuredDraft={featuredDraft} />

      <AcademicTermNotice active={props.activeTerm} filters={props.filters} district={district} olderCount={props.olderRecordCount} />

      <DraftWorkList drafts={props.drafts} />

      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>รายการบันทึกรายสัปดาห์</CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground">ค้นหา ตรวจสอบ แก้ไข และพิมพ์ข้อมูล</p>
            </div>
            <Badge variant="outline" className="self-start px-2.5 py-0.5 font-semibold sm:self-auto">
              {number(totalRecords)} รายการ
            </Badge>
          </div>
          <Filters filters={props.filters} weeks={props.availableWeeks || []} tambons={props.tambonOptions || []} district={district} current={props.activeTerm} />
        </CardHeader>
        <CardContent>
          <ExportPanel filters={props.filters} availableWeeks={props.availableWeeks} />
          <RecordsList records={props.records} />
        </CardContent>
      </Card>
    </AppShell>
  )
}
