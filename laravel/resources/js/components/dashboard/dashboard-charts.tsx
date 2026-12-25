import { AppLink as Link } from '@/components/app-link'
import { ArrowRight, ChartLineUp, ChartPieSlice, ClockCounterClockwise } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { IconBadge } from '@/components/ui/icon-badge'
import { number } from '@/lib/utils'
import type { RecordRow } from '@/types'

type WeeklyPoint = {
  week: number
  present: number
  total: number
  records: number
  rate: number
}

type LevelSlice = {
  label: string
  shortLabel: string
  count: number
  students: number
  present: number
  color: string
  dotClass: string
  share: number
}

export type DashboardChartDraft = {
  id: string
  week: string | number
  completed: number
  total: number
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  let path = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = Math.max(16, Math.min(168, p1.y + (p2.y - p0.y) / 6))
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = Math.max(16, Math.min(168, p2.y - (p3.y - p1.y) / 6))
    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return path
}

const LEVEL_META: { match: string; label: string; shortLabel: string; color: string; dotClass: string }[] = [
  { match: 'ประถมศึกษา', label: 'ประถมศึกษา', shortLabel: 'ประถม', color: '#2563EB', dotClass: 'bg-blue-600' },
  { match: 'มัธยมศึกษาตอนต้น', label: 'มัธยมศึกษาตอนต้น', shortLabel: 'ม.ต้น', color: '#6366F1', dotClass: 'bg-indigo-500' },
  { match: 'มัธยมศึกษาตอนปลาย', label: 'มัธยมศึกษาตอนปลาย', shortLabel: 'ม.ปลาย', color: '#10B981', dotClass: 'bg-emerald-500' },
]

export function DashboardCharts({
  records,
  featuredDraft,
}: {
  records: RecordRow[]
  featuredDraft?: DashboardChartDraft | null
}) {
  const weekly = useMemo<WeeklyPoint[]>(() => {
    const map = new Map<number, { present: number; total: number; records: number }>()
    for (const record of records) {
      const week = Number(record.week) || 0
      if (week <= 0) continue
      const entry = map.get(week) || { present: 0, total: 0, records: 0 }
      entry.present += Number(record.present) || 0
      entry.total += Number(record.total) || 0
      entry.records += 1
      map.set(week, entry)
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .slice(-14)
      .map(([week, value]) => ({
        week,
        present: value.present,
        total: value.total,
        records: value.records,
        rate: value.total > 0 ? Math.min(100, Math.max(0, (value.present / value.total) * 100)) : 0,
      }))
  }, [records])

  const { levels, grand, unit } = useMemo(() => {
    const totals = new Map<string, { count: number; students: number; present: number }>()
    for (const record of records) {
      const name = (record.level || '').trim() || 'อื่น ๆ'
      const current = totals.get(name) || { count: 0, students: 0, present: 0 }
      current.count += 1
      current.students += Number(record.total) || 0
      current.present += Number(record.present) || 0
      totals.set(name, current)
    }
    const ordered: Omit<LevelSlice, 'share'>[] = LEVEL_META.map((meta) => {
      const found = totals.get(meta.match)
      totals.delete(meta.match)
      return {
        label: meta.label,
        shortLabel: meta.shortLabel,
        color: meta.color,
        dotClass: meta.dotClass,
        count: found?.count || 0,
        students: found?.students || 0,
        present: found?.present || 0,
      }
    })
    for (const [name, value] of totals.entries()) {
      ordered.push({
        label: name,
        shortLabel: name,
        color: '#94A3B8',
        dotClass: 'bg-slate-400',
        count: value.count,
        students: value.students,
        present: value.present,
      })
    }
    const useStudents = ordered.some((item) => item.students > 0)
    const grand = ordered.reduce((sum, item) => sum + (useStudents ? item.students : item.count), 0)
    const levels: LevelSlice[] = ordered
      .filter((item) => (useStudents ? item.students > 0 : item.count > 0) || LEVEL_META.some((m) => m.label === item.label))
      .map((item) => ({
        ...item,
        share: grand > 0 ? ((useStudents ? item.students : item.count) / grand) * 100 : 0,
      }))
    return { levels, grand, unit: useStudents ? 'คน-ครั้ง' : 'บันทึก' }
  }, [records])

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  const activeIndex = hoveredIndex !== null && hoveredIndex < weekly.length ? hoveredIndex : Math.max(0, weekly.length - 1)
  const activePoint = weekly[activeIndex] || null

  const chartCoords = useMemo(() => {
    const left = 44
    const right = 612
    const top = 22
    const bottom = 166
    const height = bottom - top
    const count = weekly.length
    return weekly.map((point, index) => {
      const x = count === 1 ? (left + right) / 2 : left + ((right - left) * index) / (count - 1)
      const y = bottom - (point.rate / 100) * height
      return { x, y, point }
    })
  }, [weekly])

  const linePath = useMemo(() => buildSmoothPath(chartCoords), [chartCoords])
  const areaPath = useMemo(() => {
    if (!chartCoords.length) return ''
    if (chartCoords.length === 1) {
      const { x, y } = chartCoords[0]
      return `M ${x - 24} 166 L ${x - 24} ${y} L ${x + 24} ${y} L ${x + 24} 166 Z`
    }
    const first = chartCoords[0]
    const last = chartCoords[chartCoords.length - 1]
    return `${linePath} L ${last.x.toFixed(1)} 166 L ${first.x.toFixed(1)} 166 Z`
  }, [chartCoords, linePath])

  const donutRadius = 42
  const donutCircumference = 2 * Math.PI * donutRadius
  const totalSliceWeight = levels.reduce((sum, item) => sum + item.share, 0)
  let runningOffset = 0
  const donutSegments = levels.map((slice) => {
    const length = totalSliceWeight > 0 ? (slice.share / 100) * donutCircumference : 0
    const dashOffset = -runningOffset
    runningOffset += length
    return { slice, length, dashOffset }
  })

  return (
    <section className="mb-5 grid gap-3.5 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]" aria-label="แผนภูมิสรุปภาพรวม">
      {/* Weekly Attendance Trend Area Chart */}
      <article className="surface-elevated flex min-w-0 flex-col rounded-2xl border border-border/85 bg-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <IconBadge tone="blue" size="sm">
              <ChartLineUp size={16} weight="duotone" />
            </IconBadge>
            <div>
              <h2 className="text-[13px] font-semibold text-foreground sm:text-sm">แนวโน้มการเข้าเรียนรายสัปดาห์</h2>
              <p className="text-[11px] text-muted-foreground">อัตรามาเรียนจากรายการที่แสดงตามตัวกรอง</p>
            </div>
          </div>
          {activePoint && (
            <div className="rounded-xl border border-border/80 bg-muted/45 px-2.5 py-1 text-right">
              <span className="block text-[10px] text-muted-foreground">สัปดาห์ที่ {activePoint.week}</span>
              <b className="text-xs font-bold tabular-nums text-primary">
                {activePoint.rate.toFixed(1)}% <span className="font-normal text-muted-foreground">({number(activePoint.present)}/{number(activePoint.total)} คน)</span>
              </b>
            </div>
          )}
        </div>

        {weekly.length > 0 ? (
          <div className="relative mt-auto w-full">
            <svg viewBox="0 0 640 198" className="h-[175px] w-full overflow-visible sm:h-[190px]" role="img" aria-label="กราฟเส้นแสดงแนวโน้มอัตราการเข้าเรียนรายสัปดาห์">
              <defs>
                <linearGradient id="sena-attendance-area" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563EB" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#2563EB" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {[100, 75, 50, 25, 0].map((tick) => {
                const y = 166 - (tick / 100) * 144
                return (
                  <g key={tick}>
                    <line x1="42" x2="616" y1={y} y2={y} stroke="currentColor" strokeDasharray={tick === 0 ? undefined : '3 4'} className="text-border/80" strokeWidth="1" />
                    <text x="35" y={y + 3.5} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">
                      {tick}%
                    </text>
                  </g>
                )
              })}

              <path d={areaPath} fill="url(#sena-attendance-area)" />
              <path d={linePath} fill="none" stroke="#2563EB" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />

              {chartCoords.map(({ x, y, point }, index) => {
                const isActive = index === activeIndex
                return (
                  <g
                    key={point.week}
                    onPointerEnter={() => setHoveredIndex(index)}
                  >
                    {isActive && (
                      <line x1={x} x2={x} y1={y + 5} y2="166" stroke="#2563EB" strokeOpacity="0.26" strokeDasharray="3 3" strokeWidth="1.2" />
                    )}
                    <circle cx={x} cy={y} r="13" fill="transparent" />
                    <circle
                      cx={x}
                      cy={y}
                      r={isActive ? 5 : 3.5}
                      className="transition-all duration-150"
                      fill={isActive ? '#2563EB' : '#FFFFFF'}
                      stroke="#2563EB"
                      strokeWidth={isActive ? 2.25 : 1.75}
                    />
                    <text x={x} y="186" textAnchor="middle" className={`text-[10px] tabular-nums ${isActive ? 'fill-primary font-semibold' : 'fill-muted-foreground'}`}>
                      ส.{point.week}
                    </text>
                  </g>
                )
              })}

              {activePoint && chartCoords[activeIndex] && (() => {
                const { x, y } = chartCoords[activeIndex]
                const clampedX = Math.max(88, Math.min(552, x))
                const tooltipY = Math.max(2, y - 34)
                return (
                  <g className="pointer-events-none" transform={`translate(${clampedX}, ${tooltipY})`}>
                    <rect x="-62" y="0" width="124" height="24" rx="7" className="fill-slate-900 dark:fill-slate-100" />
                    <text x="0" y="15.5" textAnchor="middle" className="fill-white text-[10.5px] font-semibold tabular-nums dark:fill-slate-900">
                      สัปดาห์ {activePoint.week} · {activePoint.rate.toFixed(1)}%
                    </text>
                  </g>
                )
              })()}
            </svg>
            <details className="mt-2 text-xs">
              <summary className="focus-ring w-fit cursor-pointer rounded py-1.5 font-medium text-primary">ดูตัวเลขรายสัปดาห์</summary>
              <ul className="grid gap-1.5 py-2">
                {weekly.map(point => <li key={point.week}>สัปดาห์ที่ {point.week} มาเรียน {number(point.present)} จาก {number(point.total)} คน-ครั้ง ({point.rate.toFixed(1)}%)</li>)}
              </ul>
            </details>
          </div>
        ) : (
          <div className="grid min-h-[175px] place-items-center rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 text-center">
            <div>
              <ChartLineUp size={24} weight="duotone" className="mx-auto text-muted-foreground/70" />
              <p className="mt-2 text-xs font-medium text-foreground">ยังไม่มีข้อมูลแนวโน้มในภาคเรียนนี้</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">กราฟจะแสดงอัตโนมัติเมื่อมีบันทึกหลังการสอน</p>
            </div>
          </div>
        )}
      </article>

      {/* Level Distribution Donut + Featured Draft Strip */}
      <article className="surface-elevated flex min-w-0 flex-col justify-between gap-3.5 rounded-2xl border border-border/85 bg-card p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-2.5">
            <IconBadge tone="indigo" size="sm">
              <ChartPieSlice size={16} weight="duotone" />
            </IconBadge>
            <div>
              <h2 className="text-[13px] font-semibold text-foreground sm:text-sm">สัดส่วนตามระดับชั้น</h2>
              <p className="text-[11px] text-muted-foreground">{unit === 'คน-ครั้ง' ? 'รวมยอดผู้เรียนทุกบันทึก คนเดิมนับซ้ำได้' : 'ไม่มีจำนวนผู้เรียน จึงแสดงตามจำนวนบันทึก'}</p>
            </div>
          </div>

          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
            <div className="relative grid size-[116px] shrink-0 place-items-center">
              <svg viewBox="0 0 110 110" className="size-full -rotate-90" role="img" aria-label="กราฟโดนัทแสดงสัดส่วนตามระดับชั้น">
                <circle cx="55" cy="55" r={donutRadius} fill="none" stroke="currentColor" strokeWidth="11" className="text-muted/80" />
                {donutSegments.map(({ slice, length, dashOffset }) =>
                  length > 0 ? (
                    <circle
                      key={slice.label}
                      cx="55"
                      cy="55"
                      r={donutRadius}
                      fill="none"
                      stroke={slice.color}
                      strokeWidth="11"
                      strokeDasharray={`${Math.max(0, length - 2)} ${donutCircumference}`}
                      strokeDashoffset={dashOffset}
                      strokeLinecap="round"
                    />
                  ) : null,
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <strong className="text-lg font-bold tracking-tight tabular-nums text-foreground">
                  {number(grand)}
                </strong>
                <span className="text-[10px] text-muted-foreground">{unit}</span>
              </div>
            </div>

            <ul className="grid w-full min-w-0 flex-1 gap-2 text-xs">
              {levels.map((slice) => (
                <li key={slice.label} className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                    <span className={`size-2 shrink-0 rounded-full ${slice.dotClass}`} aria-hidden="true" />
                    <span className="truncate font-medium text-foreground">{slice.shortLabel}</span>
                  </span>
                  <span className="shrink-0 tabular-nums font-semibold text-foreground">
                    {slice.share.toFixed(0)}%
                    <span className="ml-1 text-[10.5px] font-normal text-muted-foreground">({number(unit === 'คน-ครั้ง' ? slice.students : slice.count)} {unit})</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {featuredDraft && (
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/75 p-3 dark:border-amber-900/60 dark:bg-amber-950/35">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <ClockCounterClockwise size={15} weight="duotone" className="shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="truncate text-[11.5px] font-semibold text-amber-950 dark:text-amber-100">
                  งานค้าง · สัปดาห์ {featuredDraft.week} ({featuredDraft.completed}/{featuredDraft.total})
                </span>
              </div>
              <Link
                href={`/records/create?draft=${encodeURIComponent(featuredDraft.id)}`}
                className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-amber-800 shadow-xs transition-colors hover:bg-amber-100/80 dark:text-amber-200 dark:hover:bg-amber-900/50"
              >
                ทำต่อ
                <ArrowRight size={11} weight="bold" />
              </Link>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-900/60">
              <div
                className="h-full rounded-full bg-amber-500 transition-[width] duration-200"
                style={{ width: `${Math.min(100, Math.round((featuredDraft.completed / Math.max(1, featuredDraft.total)) * 100))}%` }}
              />
            </div>
          </div>
        )}
      </article>
    </section>
  )
}
