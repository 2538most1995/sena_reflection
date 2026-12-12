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
  ImageSquare,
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
import { groupRecordsByWeek, toRecordArray, type WeekGroup } from '@/lib/dashboard-records'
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
        'surface-elevated min-w-0 rounded-2xl border bg-card p-4 transition-all duration-150 sm:p-5',
        emphasized ? 'border-blue-200/90 ring-1 ring-blue-100/80 dark:border-blue-800/70 dark:ring-blue-950/70' : 'border-border/85',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-muted-foreground sm:text-[13px]">{label}</span>
        <IconBadge tone={tone} size="sm">
          <Icon size={17} weight="duotone" />
        </IconBadge>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-1.5 sm:mt-4 sm:gap-2">
        <strong className={cn('text-2xl font-bold tracking-tight tabular-nums sm:text-[30px]', emphasized ? 'text-primary' : 'text-foreground')}>
          {value}
        </strong>
        <span className="text-xs font-normal text-muted-foreground sm:text-sm">{unit}</span>
      </div>
      {typeof progress === 'number' ? (
        <div className="mt-3 space-y-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
          </div>
          {detail && <p className="truncate text-[11px] text-muted-foreground">{detail}</p>}
        </div>
      ) : detail ? (
        <p className="mt-2 truncate text-[11px] text-muted-foreground">{detail}</p>
      ) : (
        <div className="mt-2 h-4" aria-hidden="true" />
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
    <section className="surface-elevated mb-6 rounded-2xl border border-border/85 bg-card p-4 sm:p-5" aria-labelledby="draft-work-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <IconBadge tone="amber" size="md">
            <ClockCounterClockwise size={19} weight="duotone" />
          </IconBadge>
          <div>
            <h2 id="draft-work-heading" className="text-sm font-semibold text-foreground">
              งานที่ทำค้างไว้
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">ร่างบันทึกบนเซิร์ฟเวอร์ กลับมาทำต่อจากอุปกรณ์เครื่องเดิมหรือเครื่องอื่นได้</p>
          </div>
        </div>
        <Badge variant="warning" className="self-start sm:self-auto">
          {items.length} ฉบับร่าง
        </Badge>
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {items.slice(0, 6).map((draft) => {
          const scope = draft.scope || draft.payload?.scope || { tambon: '', year: '', semester: '', week: '', date: '' }
          const { completed, totalLevels } = draftProgress(draft)
          return (
            <article key={draft.id} className="flex flex-col rounded-xl border border-border/80 bg-background/70 p-3.5 transition-colors hover:border-primary/30">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <b className="text-xs font-semibold text-foreground sm:text-sm">สัปดาห์ {scope.week || 'ยังไม่เลือก'}</b>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    ปี {scope.year} · ภาคเรียน {scope.semester}
                  </p>
                </div>
                <Badge variant={completed === totalLevels ? 'success' : 'warning'} className="text-[11px]">
                  {completed}/{totalLevels} ระดับ
                </Badge>
              </div>
              <div className="mt-3.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-label={`ทำเสร็จ ${completed} จาก ${totalLevels} ระดับ`}>
                <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${(completed / totalLevels) * 100}%` }} />
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                <span>{scope.date || 'ยังไม่เลือกวันที่'}</span>
                <span>{draft.images_count || 0} รูป</span>
              </div>
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm" className="flex-1 rounded-xl">
                  <Link href={`/records/create?draft=${encodeURIComponent(draft.id)}`}>
                    ทำต่อจากร่างนี้
                    <ArrowRight size={14} weight="bold" />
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
    <div className="rounded-2xl border border-border/75 bg-muted/30 p-3.5 sm:p-4">
      <div className="flex items-center justify-between sm:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="flex items-center gap-2 text-xs font-semibold text-foreground focus-visible:outline-none"
          aria-expanded={mobileOpen}
        >
          <Funnel size={15} className="text-primary" weight="duotone" />
          <span>ตัวกรองข้อมูล</span>
          {activeCount > 0 && (
            <Badge variant="default" className="px-2 py-0 text-[10px]">
              {activeCount} ตัวกรอง
            </Badge>
          )}
        </button>
        <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => setMobileOpen((prev) => !prev)}>
          {mobileOpen ? (
            <span className="flex items-center gap-1">
              ซ่อน <CaretUp size={13} />
            </span>
          ) : (
            <span className="flex items-center gap-1">
              เปิดตัวกรอง <CaretDown size={13} />
            </span>
          )}
        </Button>
      </div>

      <form onSubmit={apply} className={cn('pt-3 sm:pt-0', !mobileOpen && 'hidden sm:block')}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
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
              <MagnifyingGlass size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={data.search} onChange={(event) => setData({ ...data, search: event.target.value })} className="pl-9" placeholder="ชื่อหรือรหัสวิชา" />
            </div>
          </FormField>
        </div>

        <div className="mt-3.5 flex items-center justify-end gap-2 border-t border-border/60 pt-3">
          {hasAnyFilter && (
            <Button type="button" variant="ghost" size="sm" onClick={reset} className="h-9 gap-1 rounded-xl text-xs text-muted-foreground hover:text-foreground">
              <X size={14} />
              ล้างค่า
            </Button>
          )}
          <Button type="submit" size="sm" className="h-9 gap-1.5 rounded-xl px-4 text-xs font-semibold">
            <MagnifyingGlass size={14} weight="bold" />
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
    <Button asChild variant="outline" size="sm" className="rounded-xl">
      <Link href={`/records/create?${query}`}>
        <Plus size={14} weight="bold" />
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
      <div className="grid min-h-56 place-items-center rounded-2xl border border-dashed border-border bg-muted/20 px-6 text-center">
        <div>
          <IconBadge tone="blue" size="lg" className="mx-auto">
            <Books size={24} weight="duotone" />
          </IconBadge>
          <b className="mt-3 block text-sm font-semibold text-foreground">ไม่พบรายการบันทึก</b>
          <p className="mt-1 text-xs text-muted-foreground">เปลี่ยนตัวกรองหรือสร้างบันทึกรายสัปดาห์ใหม่</p>
          <Button asChild size="sm" className="mt-4 rounded-xl">
            <Link href="/records/create">
              <Plus size={15} weight="bold" />
              สร้างบันทึกใหม่
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div>
          แสดงรายการรายสัปดาห์: <b className="font-semibold text-foreground">{groups.length}</b> สัปดาห์ (รวม <b className="font-semibold text-foreground">{recordList.length}</b> บันทึก)
        </div>
        <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 rounded-xl text-xs text-muted-foreground hover:text-foreground" onClick={toggleAll}>
          {allExpanded ? (
            <>
              <CaretUp size={14} /> หุบระดับชั้นทั้งหมด
            </>
          ) : (
            <>
              <CaretDown size={14} /> คลี่ดูระดับชั้นทั้งหมด
            </>
          )}
        </Button>
      </div>

      {/* Desktop Minimal Data Table */}
      <div className="hidden overflow-x-auto rounded-2xl border border-border/80 bg-card lg:block">
        <table className="w-full min-w-[960px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border/80 bg-muted/40 text-xs font-semibold text-muted-foreground">
              <th className="px-4 py-3.5">สัปดาห์</th>
              <th className="px-4 py-3.5">วันที่สอน</th>
              <th className="px-4 py-3.5">ปี / ภาค</th>
              <th className="px-4 py-3.5">ตำบล</th>
              <th className="px-4 py-3.5">ระดับชั้นที่บันทึก</th>
              <th className="px-4 py-3.5">การเข้าเรียนรวม</th>
              <th className="px-4 py-3.5">รูปภาพรวม</th>
              <th className="px-4 py-3.5 text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {groups.map((group) => {
              const isExpanded = !!expandedKeys[group.key]
              const groupRate = group.totalStudents > 0 ? Math.min(100, Math.round((group.totalPresent / group.totalStudents) * 100)) : 0
              return (
                <Fragment key={group.key}>
                  <tr className="cursor-pointer transition-colors hover:bg-muted/35" onClick={() => toggleExpand(group.key)}>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <Badge variant="default" className="font-semibold">
                        {`สัปดาห์ที่ ${group.week}`}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs font-medium text-foreground">{group.date ? thaiDate(group.date) : '-'}</td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <b className="text-xs font-semibold tabular-nums text-foreground">{group.year}</b>
                      <small className="block text-[11px] text-muted-foreground">ภาคเรียน {group.semester}</small>
                    </td>
                    <td className="px-4 py-3.5 text-xs font-medium text-foreground">{group.tambonName}</td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {[...new Set(group.records.map((record) => record.level || '-'))].map((level) => (
                          <Badge key={level} variant={levelBadgeVariant(level)} className="text-[11px]">
                            {level}
                          </Badge>
                        ))}
                        <span className="ml-1 text-[11px] text-muted-foreground">({group.records.length})</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${groupRate}%` }} />
                        </div>
                        <span className="text-xs font-semibold tabular-nums text-foreground">
                          {number(group.totalPresent)}/{number(group.totalStudents)}
                          <span className="ml-1 font-normal text-muted-foreground">({groupRate}%)</span>
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <ImageSquare size={14} weight="duotone" className="text-muted-foreground/80" />
                        {group.totalImages} รูป
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 rounded-xl px-2.5 text-xs font-medium"
                          onClick={(e) => e.stopPropagation()}
                          title={`พิมพ์ PDF สัปดาห์ที่ ${group.week}`}
                        >
                          <Link
                            href={appUrl(`/exports/browser-print?scope=week&year=${group.year}&semester=${group.semester}&week=${group.week}${group.records[0]?.tambon ? `&tambon=${group.records[0].tambon}` : ''}`)}
                            rel="noopener"
                          >
                            <FilePdf size={15} weight="duotone" className="text-indigo-600 dark:text-indigo-400" />
                            PDF สัปดาห์นี้
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          variant={isExpanded ? 'secondary' : 'outline'}
                          size="sm"
                          className="h-8 gap-1.5 rounded-xl text-xs"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleExpand(group.key)
                          }}
                        >
                          {isExpanded ? (
                            <>
                              <CaretUp size={14} /> ซ่อนระดับชั้น
                            </>
                          ) : (
                            <>
                              <CaretDown size={14} /> ดูระดับชั้น ({group.records.length})
                            </>
                          )}
                        </Button>
                      </div>
                    </td>
                  </tr>

                  {isExpanded && (
                    <tr className="bg-muted/25">
                      <td colSpan={8} className="p-3.5 sm:p-4">
                        <div className="rounded-2xl border border-border/80 bg-card p-3.5 sm:p-4">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge variant="default">สัปดาห์ที่ {group.week}</Badge>
                              <span className="text-xs font-semibold text-foreground">รายการบันทึก ({group.records.length})</span>
                            </div>
                            <AddGroupRecord group={group} />
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-border/80 bg-background/60">
                            <table className="w-full border-collapse text-left text-sm">
                              <thead>
                                <tr className="border-b border-border/75 bg-muted/40 text-xs font-semibold text-muted-foreground">
                                  <th className="px-3.5 py-2.5">ระดับชั้น</th>
                                  <th className="px-3.5 py-2.5">รายวิชา</th>
                                  <th className="px-3.5 py-2.5">การเข้าเรียน</th>
                                  <th className="px-3.5 py-2.5">รูปภาพ</th>
                                  <th className="px-3.5 py-2.5 text-right font-medium">
                                    <span className="sr-only">จัดการ</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {group.records.map((record) => {
                                  const canDelete = district || (record.tambon && record.tambon === auth?.user?.tambon)
                                  return (
                                    <tr key={record.id} className="transition-colors hover:bg-muted/35">
                                      <td className="whitespace-nowrap px-3.5 py-3">
                                        <Badge variant={levelBadgeVariant(record.level)}>{record.level || '-'}</Badge>
                                      </td>
                                      <td className="max-w-64 px-3.5 py-3">
                                        <b className="block truncate text-xs font-semibold text-foreground">{record.subject}</b>
                                        <small className="block truncate text-[11px] text-muted-foreground">{record.subject_code || 'ไม่ระบุรหัสวิชา'}</small>
                                        <small className="block text-[11px] text-muted-foreground">{record.class_name || record.class_group_code}</small>
                                      </td>
                                      <td className="whitespace-nowrap px-3.5 py-3 text-xs tabular-nums">
                                        <b className="font-semibold text-foreground">
                                          {number(record.present)}/{number(record.total)}
                                        </b>
                                        <span className="ml-1 text-[11px] text-muted-foreground">คน</span>
                                      </td>
                                      <td className="whitespace-nowrap px-3.5 py-3 text-xs tabular-nums text-muted-foreground">{record.images_count || 0} รูป</td>
                                      <td className="px-3.5 py-3 text-right">
                                        <div className="flex items-center justify-end gap-1.5">
                                          <Button asChild variant="outline" size="sm" className="h-8 w-8 rounded-xl p-0 text-muted-foreground hover:text-primary" title="ดูรายละเอียดบันทึก">
                                            <Link href={`/records/${record.id}`}>
                                              <Eye size={16} weight="duotone" />
                                              <span className="sr-only">ดูรายละเอียด</span>
                                            </Link>
                                          </Button>

                                          <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="h-8 gap-1.5 rounded-xl border-indigo-200/80 bg-indigo-50/70 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100/80 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-300"
                                            title={`พิมพ์ PDF ${record.level || ''}`}
                                          >
                                            <a href={appUrl(`/records/${record.id}/browser-print`)} rel="noopener">
                                              <FilePdf size={15} weight="duotone" />
                                              พิมพ์ PDF
                                            </a>
                                          </Button>

                                          <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="h-8 gap-1.5 rounded-xl border-blue-200/80 bg-blue-50/70 px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100/80 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-300"
                                            title="จัดเอกสารก่อนพิมพ์"
                                          >
                                            <Link href={`/records/${record.id}/document`}>
                                              <Printer size={15} weight="duotone" />
                                              จัดเอกสาร
                                            </Link>
                                          </Button>

                                          <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                            className="h-8 gap-1.5 rounded-xl border-emerald-200/80 bg-emerald-50/70 px-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100/80 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                                            title="แก้ไขบันทึก"
                                          >
                                            <Link href={`/records/${record.id}/edit`}>
                                              <NotePencil size={15} weight="duotone" />
                                              แก้ไข
                                            </Link>
                                          </Button>

                                          {canDelete && (
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="sm"
                                              className="h-8 gap-1.5 rounded-xl border-rose-200/80 bg-rose-50/70 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100/80 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300"
                                              disabled={deletingId === record.id}
                                              onClick={(e) => {
                                                e.stopPropagation()
                                                handleDelete(record)
                                              }}
                                              title="ลบบันทึกหลังสอน"
                                            >
                                              <Trash size={15} weight="duotone" />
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

      {/* Mobile Card List with Level Accordion */}
      <div className="grid gap-3 lg:hidden">
        {groups.map((group) => {
          const isExpanded = !!expandedKeys[group.key]
          const groupRate = group.totalStudents > 0 ? Math.min(100, Math.round((group.totalPresent / group.totalStudents) * 100)) : 0
          return (
            <article key={group.key} className="surface-elevated rounded-2xl border border-border/85 bg-card p-4">
              <div className="flex cursor-pointer items-start justify-between gap-3" onClick={() => toggleExpand(group.key)}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="default" className="font-semibold">
                      {`สัปดาห์ที่ ${group.week}`}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      ปี {group.year} · ภาค {group.semester}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-muted-foreground">
                    {group.tambonName} {group.date ? `· ${thaiDate(group.date)}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button asChild variant="outline" size="sm" className="h-8 gap-1 rounded-xl px-2.5 text-xs font-medium" onClick={(e) => e.stopPropagation()} title={`พิมพ์ PDF สัปดาห์ที่ ${group.week}`}>
                    <Link
                      href={appUrl(`/exports/browser-print?scope=week&year=${group.year}&semester=${group.semester}&week=${group.week}${group.records[0]?.tambon ? `&tambon=${group.records[0].tambon}` : ''}`)}
                      rel="noopener"
                    >
                      <FilePdf size={14} weight="duotone" className="text-indigo-600 dark:text-indigo-400" />
                      PDF
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant={isExpanded ? 'secondary' : 'outline'}
                    size="sm"
                    className="h-8 shrink-0 gap-1 rounded-xl px-2.5 text-xs"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleExpand(group.key)
                    }}
                  >
                    {isExpanded ? <CaretUp size={14} /> : <CaretDown size={14} />}
                    {isExpanded ? 'ซ่อน' : `ระดับ (${group.records.length})`}
                  </Button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {group.records.map((r) => (
                  <Badge key={r.id} variant={levelBadgeVariant(r.level)} className="text-[11px]">
                    {r.level}
                  </Badge>
                ))}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
                <div>
                  มาเรียนรวม:{' '}
                  <b className="font-semibold tabular-nums text-foreground">
                    {number(group.totalPresent)}/{number(group.totalStudents)} ({groupRate}%)
                  </b>
                </div>
                <div>
                  รูปภาพรวม: <b className="font-semibold tabular-nums text-foreground">{group.totalImages} รูป</b>
                </div>
              </div>

              {isExpanded && (
                <div className="mt-3.5 space-y-2.5 border-t border-border/60 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-muted-foreground">รายการบันทึก ({group.records.length})</h4>
                    <AddGroupRecord group={group} />
                  </div>
                  {group.records.map((record) => {
                    const canDelete = district || (record.tambon && record.tambon === auth?.user?.tambon)
                    return (
                      <div key={record.id} className="rounded-xl border border-border/80 bg-muted/20 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Badge variant={levelBadgeVariant(record.level)} className="mb-1.5 text-[11px]">
                              {record.level}
                            </Badge>
                            <b className="block truncate text-sm font-semibold text-foreground">{record.subject}</b>
                            <small className="block truncate text-xs text-muted-foreground">{record.subject_code || 'ไม่ระบุรหัสวิชา'}</small>
                            <small className="block text-xs text-muted-foreground">{record.class_name || record.class_group_code}</small>
                          </div>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                          <div>
                            มาเรียน:{' '}
                            <b className="font-semibold tabular-nums text-foreground">
                              {number(record.present)}/{number(record.total)} คน
                            </b>
                          </div>
                          <div>
                            รูปภาพ: <b className="font-semibold tabular-nums text-foreground">{record.images_count || 0} รูป</b>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
                          <Button asChild variant="outline" size="sm" className="h-8 w-8 rounded-xl p-0 text-muted-foreground hover:text-primary" title="ดูรายละเอียดบันทึก">
                            <Link href={`/records/${record.id}`}>
                              <Eye size={15} weight="duotone" />
                              <span className="sr-only">ดูรายละเอียด</span>
                            </Link>
                          </Button>

                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-8 flex-1 gap-1 rounded-xl border-indigo-200/80 bg-indigo-50/70 px-2.5 text-xs font-semibold text-indigo-700 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-300"
                          >
                            <a href={appUrl(`/records/${record.id}/browser-print`)} rel="noopener">
                              <FilePdf size={14} weight="duotone" />
                              พิมพ์ PDF
                            </a>
                          </Button>

                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-8 flex-1 gap-1 rounded-xl border-blue-200/80 bg-blue-50/70 px-2.5 text-xs font-semibold text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-300"
                          >
                            <Link href={`/records/${record.id}/document`}>
                              <Printer size={14} weight="duotone" />
                              จัดเอกสาร
                            </Link>
                          </Button>

                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 rounded-xl border-emerald-200/80 bg-emerald-50/70 px-2.5 text-xs font-semibold text-emerald-700 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                          >
                            <Link href={`/records/${record.id}/edit`}>
                              <NotePencil size={14} weight="duotone" />
                              แก้ไข
                            </Link>
                          </Button>

                          {canDelete && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1 rounded-xl border-rose-200/80 bg-rose-50/70 px-2.5 text-xs font-semibold text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300"
                              disabled={deletingId === record.id}
                              onClick={() => handleDelete(record)}
                              title="ลบบันทึกหลังสอน"
                            >
                              <Trash size={14} weight="duotone" />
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
        <nav className="mt-5 flex flex-wrap justify-center gap-1" aria-label="แบ่งหน้า">
          {records!.links.map((link, index) =>
            link.url ? (
              <Button key={index} asChild variant={link.active ? 'default' : 'outline'} size="sm" className="h-9 rounded-xl">
                <Link href={link.url} preserveScroll dangerouslySetInnerHTML={{ __html: link.label }} />
              </Button>
            ) : (
              <Button key={index} variant="outline" size="sm" disabled className="h-9 rounded-xl" dangerouslySetInnerHTML={{ __html: link.label }} />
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

  return (
    <AppShell>
      <Head title="ภาพรวม" />
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-[-0.03em] text-foreground sm:text-[26px]">ภาพรวมบันทึกหลังการสอน</h1>
            {props.activeTerm?.term && (
              <Badge variant="default" className="gap-1.5 px-3 py-1 font-semibold">
                <CalendarBlank size={13} weight="bold" />
                ภาคเรียน {props.activeTerm.term}
              </Badge>
            )}
            {props.activeTerm?.source === 'sdl' && (
              <Badge variant="success" className="gap-1.5 px-2.5 py-1 font-medium">
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                SDL เชื่อมต่อแล้ว
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">ติดตามรายการ ตรวจสอบการเข้าเรียน และส่งออกเอกสาร</p>
        </div>
      </div>

      <FlashMessages />

      <section className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" aria-label="สรุปข้อมูล">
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
          unit="ของผู้เรียน"
          icon={CheckCircle}
          tone="emerald"
          progress={rate}
          detail={`${number(totalPresent)} คน จาก ${number(totalStudents)} คน`}
        />
      </section>

      <DashboardCharts records={recordList} uniqueStudents={Number(summary.unique_present_students) || 0} featuredDraft={featuredDraft} />

      <AcademicTermNotice active={props.activeTerm} filters={props.filters} district={district} olderCount={props.olderRecordCount} />

      <DraftWorkList drafts={props.drafts} />

      <Card>
        <CardHeader className="gap-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-bold sm:text-lg">รายการบันทึกรายสัปดาห์</CardTitle>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">ค้นหา ตรวจสอบ แก้ไข และพิมพ์ข้อมูล</p>
            </div>
            <Badge variant="outline" className="self-start px-3 py-1 text-xs font-semibold sm:self-auto">
              {number(totalRecords)} รายการ
            </Badge>
          </div>
          <Filters filters={props.filters} weeks={props.availableWeeks || []} tambons={props.tambonOptions || []} district={district} current={props.activeTerm} />
        </CardHeader>
        <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
          <ExportPanel filters={props.filters} availableWeeks={props.availableWeeks} />
          <RecordsList records={props.records} />
        </CardContent>
      </Card>
    </AppShell>
  )
}
