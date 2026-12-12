import { appRouter as router } from '@/lib/app-router'
import { Head, usePage } from '@inertiajs/react'
import * as Tabs from '@radix-ui/react-tabs'
import { ChartBarHorizontal, ChartDonut, CheckCircle, GraduationCap, MagnifyingGlass, Student, UserMinus, UsersThree } from '@phosphor-icons/react'
import { FormEvent, useEffect, useState } from 'react'
import { AppShell, PageHeader } from '@/components/app-shell'
import { AcademicTermNotice, type ActiveAcademicTerm } from '@/components/academic-term-notice'
import { FormField } from '@/components/form-field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { IconBadge, type IconBadgeProps } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { cn, number } from '@/lib/utils'
import type { SharedProps, Tambon } from '@/types'

type Group = { name: string; code: string; level: string; sessions: number; students: number; present: number; absent: number; onsite: number; online: number; rate: number }
type StudentReport = { student_id: string; full_name: string; level: string; group_code: string; class_name: string; tambon_name: string; sessions: number; present: number; absent: number; onsite: number; online: number; rate: number }
type Report = { summary: { sessions: number; students: number; present: number; absent: number; onsite: number; online: number; rate: number }; levels: Group[]; classes: Group[]; students: StudentReport[] }
type Props = { report: Report; filters: Record<string, string>; tambonOptions: Tambon[]; activeTerm: ActiveAcademicTerm }

const AVATAR_TONES = [
  'bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
  'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
  'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  'bg-amber-50 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
  'bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
]

function studentInitials(name?: string | null) {
  const clean = (name || '').replace(/^(นาย|นางสาว|นาง|เด็กชาย|เด็กหญิง)\s*/u, '').trim()
  return (clean || name || 'น').slice(0, 2)
}

function AttendanceAnalyticsCharts({ report }: { report: Report }) {
  const onsite = Number(report.summary.onsite) || 0
  const online = Number(report.summary.online) || 0
  const modeTotal = onsite + online
  const onsitePct = modeTotal > 0 ? Math.round((onsite / modeTotal) * 100) : 0
  const onlinePct = modeTotal > 0 ? 100 - onsitePct : 0
  const radius = 40
  const circumference = 2 * Math.PI * radius
  const onsiteArc = modeTotal > 0 ? (onsite / modeTotal) * circumference : 0

  return (
    <section className="mb-6 grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(300px,1fr)]" aria-label="แผนภูมิวิเคราะห์การเข้าเรียน">
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <IconBadge tone="blue" size="md">
                <ChartBarHorizontal size={19} weight="duotone" />
              </IconBadge>
              <div>
                <CardTitle className="text-sm sm:text-base">อัตราการเข้าเรียนแยกตามระดับชั้นและรูปแบบ</CardTitle>
                <p className="text-xs text-muted-foreground">เปรียบเทียบสัดส่วนพบกลุ่มและออนไลน์ในแต่ละระดับ</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-blue-600" aria-hidden="true" />
                พบกลุ่ม
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-full bg-indigo-500" aria-hidden="true" />
                ออนไลน์
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {report.levels.length > 0 ? (
            <div className="grid gap-4">
              {report.levels.map((level) => {
                const denom = Math.max(1, level.present + level.absent)
                const onsiteW = Math.min(100, (level.onsite / denom) * 100)
                const onlineW = Math.min(100 - onsiteW, (level.online / denom) * 100)
                return (
                  <div key={`${level.code}-${level.name}`} className="grid gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-foreground">{level.name}</span>
                      <span className="tabular-nums font-bold text-foreground">
                        {level.rate}%{' '}
                        <span className="font-normal text-muted-foreground">
                          (พบกลุ่ม {number(level.onsite)} · ออนไลน์ {number(level.online)})
                        </span>
                      </span>
                    </div>
                    <div className="flex h-3 overflow-hidden rounded-full bg-muted/80" aria-label={`${level.name} อัตรามาเรียน ${level.rate}%`}>
                      {onsiteW > 0 && <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${onsiteW}%` }} />}
                      {onlineW > 0 && <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${onlineW}%` }} />}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="grid min-h-36 place-items-center rounded-xl border border-dashed bg-muted/20 text-xs text-muted-foreground">ยังไม่มีข้อมูลเปรียบเทียบระดับชั้น</div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-3">
            <IconBadge tone="indigo" size="md">
              <ChartDonut size={19} weight="duotone" />
            </IconBadge>
            <div>
              <CardTitle className="text-sm sm:text-base">สัดส่วนรูปแบบการเรียนรู้</CardTitle>
              <p className="text-xs text-muted-foreground">รวมครั้งที่มาเรียนตามรูปแบบ</p>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center gap-4 sm:flex-row">
            <div className="relative grid size-28 shrink-0 place-items-center">
              <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label="สัดส่วนพบกลุ่มและออนไลน์">
                <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeWidth="11" className="text-muted/80" />
                {modeTotal > 0 && (
                  <>
                    <circle cx="50" cy="50" r={radius} fill="none" stroke="#6366F1" strokeWidth="11" strokeDasharray={`${circumference} ${circumference}`} />
                    <circle
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth="11"
                      strokeDasharray={`${onsiteArc} ${circumference}`}
                      strokeLinecap="round"
                    />
                  </>
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <b className="text-lg font-bold tabular-nums text-foreground">{onsitePct}%</b>
                <span className="text-[10px] text-muted-foreground">พบกลุ่ม</span>
              </div>
            </div>
            <div className="grid w-full flex-1 grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3 dark:border-blue-900/50 dark:bg-blue-950/35">
                <span className="block text-[11px] text-muted-foreground">พบกลุ่ม ({onsitePct}%)</span>
                <b className="mt-1 block text-base font-bold tabular-nums text-foreground">{number(onsite)}</b>
                <small className="text-[10px] text-muted-foreground">ครั้ง</small>
              </div>
              <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/35">
                <span className="block text-[11px] text-muted-foreground">ออนไลน์ ({onlinePct}%)</span>
                <b className="mt-1 block text-base font-bold tabular-nums text-foreground">{number(online)}</b>
                <small className="text-[10px] text-muted-foreground">ครั้ง</small>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  )
}

export default function Attendance({ report, filters, tambonOptions, activeTerm }: Props) {
  const district = usePage<SharedProps>().props.auth.user?.role === 'district'
  const [data, setData] = useState({ tambon: filters.tambon || '', level: filters.level || '', class_group: filters.class_group || '', search: filters.search || '', year: filters.year || '', semester: filters.semester || '', scope: filters.scope || 'current' })
  useEffect(() => setData({ tambon: filters.tambon || '', level: filters.level || '', class_group: filters.class_group || '', search: filters.search || '', year: filters.year || '', semester: filters.semester || '', scope: filters.scope || 'current' }), [filters.tambon, filters.level, filters.class_group, filters.search, filters.year, filters.semester, filters.scope])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    router.get('/attendance-analysis', data, { preserveState: true, replace: true })
  }
  return (
    <AppShell>
      <Head title="วิเคราะห์การเข้าเรียน" />
      <PageHeader title="วิเคราะห์การเข้าเรียน" description="ติดตามจำนวนครั้ง อัตรามาเรียน รูปแบบการเรียน และนักศึกษาที่ขาดเรียนตามสิทธิ์บัญชี" />
      <AcademicTermNotice active={activeTerm} filters={filters} currentUrl="/attendance-analysis" />
      <Card className="mb-6">
        <CardContent className="pt-5 sm:pt-6">
          <form onSubmit={submit} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <FormField label="ช่วงข้อมูล">
              <NativeSelect
                value={data.scope}
                onChange={(event) => {
                  const scope = event.target.value
                  setData({ ...data, scope, ...(scope === 'current' ? { year: activeTerm.year, semester: activeTerm.semester } : scope === 'all' ? { year: '', semester: '' } : {}) })
                }}
              >
                <option value="current">ภาคเรียนปัจจุบัน</option>
                <option value="selected">เลือกปี / ภาคเรียน</option>
                <option value="all">ทุกภาคเรียน</option>
              </NativeSelect>
            </FormField>
            <FormField label="ปีการศึกษา">
              <Input value={data.year} inputMode="numeric" disabled={data.scope === 'all'} onChange={(event) => setData({ ...data, year: event.target.value, scope: 'selected' })} />
            </FormField>
            <FormField label="ภาคเรียน">
              <NativeSelect value={data.semester} disabled={data.scope === 'all'} onChange={(event) => setData({ ...data, semester: event.target.value, scope: 'selected' })}>
                <option value="">ทุกภาคเรียน</option>
                {['1', '2', '3'].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            {district && (
              <FormField label="ตำบล">
                <NativeSelect value={data.tambon} onChange={(event) => setData({ ...data, tambon: event.target.value })}>
                  <option value="">ทุกตำบล</option>
                  {tambonOptions.map((tambon) => (
                    <option key={tambon.id} value={tambon.id}>
                      {tambon.name}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
            )}
            <FormField label="ระดับชั้น">
              <NativeSelect value={data.level} onChange={(event) => setData({ ...data, level: event.target.value })}>
                <option value="">ทุกระดับ</option>
                {['ประถมศึกษา', 'มัธยมศึกษาตอนต้น', 'มัธยมศึกษาตอนปลาย'].map((level) => (
                  <option key={level}>{level}</option>
                ))}
              </NativeSelect>
            </FormField>
            <FormField label="กลุ่มเรียน">
              <Input value={data.class_group} onChange={(event) => setData({ ...data, class_group: event.target.value })} placeholder="ชื่อหรือรหัสกลุ่ม" />
            </FormField>
            <FormField label="ค้นหานักศึกษา" className={district ? '' : 'xl:col-span-2'}>
              <div className="relative">
                <MagnifyingGlass size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input value={data.search} onChange={(event) => setData({ ...data, search: event.target.value })} className="pl-10" placeholder="ชื่อหรือรหัสนักศึกษา" />
              </div>
            </FormField>
            <div className="flex items-end gap-2">
              {Object.values(data).some(Boolean) && (
                <Button type="button" variant="ghost" onClick={() => router.get('/attendance-analysis')}>
                  ล้างค่า
                </Button>
              )}
              <Button type="submit" className="gap-1.5">
                <MagnifyingGlass size={15} weight="bold" />
                ค้นหา
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <section className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Metric label="ครั้งที่จัดการเรียนรู้" value={report.summary.sessions} unit="ครั้ง" icon={UsersThree} tone="blue" />
        <Metric label="นักศึกษาที่มีข้อมูล" value={report.summary.students} unit="คน" icon={GraduationCap} tone="indigo" />
        <Metric label="รายการขาดเรียน" value={report.summary.absent} unit="ครั้ง" icon={UserMinus} tone="rose" />
        <Metric label="อัตรามาเรียน" value={report.summary.rate} unit="%" icon={CheckCircle} tone="emerald" accent />
      </section>

      <AttendanceAnalyticsCharts report={report} />

      <Tabs.Root defaultValue="classes">
        <Tabs.List className="mb-4 inline-grid w-full grid-cols-3 gap-1.5 rounded-2xl border border-border/80 bg-muted/60 p-1.5 sm:w-auto sm:min-w-[380px]">
          <Tabs.Trigger value="classes" className="focus-ring cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-muted-foreground transition-all data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs">
            กลุ่มเรียน
          </Tabs.Trigger>
          <Tabs.Trigger value="levels" className="focus-ring cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-muted-foreground transition-all data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs">
            ระดับชั้น
          </Tabs.Trigger>
          <Tabs.Trigger value="students" className="focus-ring cursor-pointer rounded-xl px-4 py-2 text-sm font-semibold text-muted-foreground transition-all data-[state=active]:bg-card data-[state=active]:text-primary data-[state=active]:shadow-xs">
            นักศึกษา
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="classes" className="outline-none">
          <GroupTable title="สรุปตามกลุ่มเรียน" rows={report.classes} />
        </Tabs.Content>
        <Tabs.Content value="levels" className="outline-none">
          <GroupTable title="สรุปตามระดับชั้น" rows={report.levels} />
        </Tabs.Content>
        <Tabs.Content value="students" className="outline-none">
          <StudentTable rows={report.students} />
        </Tabs.Content>
      </Tabs.Root>
    </AppShell>
  )
}

function Metric({ label, value, unit, icon: Icon, tone, accent }: { label: string; value: number; unit: string; icon: React.ElementType; tone: IconBadgeProps['tone']; accent?: boolean }) {
  return (
    <article
      className={cn(
        'surface-elevated rounded-2xl border bg-card p-4 sm:p-5',
        accent ? 'border-blue-200/90 ring-1 ring-blue-100/80 dark:border-blue-800/70 dark:ring-blue-950/70' : 'border-border/85',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-muted-foreground sm:text-sm">{label}</span>
        <IconBadge tone={tone} size="sm">
          <Icon size={17} weight="duotone" />
        </IconBadge>
      </div>
      <div className="mt-4 flex items-baseline gap-1.5">
        <b className={cn('text-2xl font-bold tracking-tight tabular-nums sm:text-3xl', accent ? 'text-primary' : 'text-foreground')}>{number(value)}</b>
        <small className="text-xs text-muted-foreground sm:text-sm">{unit}</small>
      </div>
    </article>
  )
}

function GroupTable({ title, rows }: { title: string; rows: Group[] }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          <Badge variant="outline">{rows.length} รายการ</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <div className="overflow-x-auto rounded-xl border border-border/80">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <th className="px-4 py-3">รายการ</th>
                  <th className="px-4 py-3">ครั้ง</th>
                  <th className="px-4 py-3">นักศึกษา</th>
                  <th className="px-4 py-3">มา</th>
                  <th className="px-4 py-3">ขาด</th>
                  <th className="px-4 py-3">พบกลุ่ม</th>
                  <th className="px-4 py-3">ออนไลน์</th>
                  <th className="px-4 py-3">อัตรามา</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((row) => (
                  <tr key={`${row.code}-${row.name}-${row.level}`} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3.5">
                      <b className="font-semibold text-foreground">{row.name}</b>
                      <small className="block text-xs text-muted-foreground">{row.level || row.code}</small>
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">{number(row.sessions)}</td>
                    <td className="px-4 py-3.5 tabular-nums">{number(row.students)}</td>
                    <td className="px-4 py-3.5 tabular-nums font-medium text-emerald-700 dark:text-emerald-400">{number(row.present)}</td>
                    <td className="px-4 py-3.5 tabular-nums text-muted-foreground">{number(row.absent)}</td>
                    <td className="px-4 py-3.5 tabular-nums">{number(row.onsite)}</td>
                    <td className="px-4 py-3.5 tabular-nums">{number(row.online)}</td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <div className={cn('h-full rounded-full', row.rate >= 80 ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: `${Math.min(100, row.rate)}%` }} />
                        </div>
                        <Badge variant={row.rate >= 80 ? 'success' : 'warning'} className="tabular-nums">
                          {row.rate}%
                        </Badge>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty />
        )}
      </CardContent>
    </Card>
  )
}

function StudentTable({ rows }: { rows: StudentReport[] }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>รายบุคคล</CardTitle>
          <Badge variant="outline">{rows.length} คน</Badge>
        </div>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <div className="overflow-x-auto rounded-xl border border-border/80">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                  <th className="px-4 py-3">นักศึกษา</th>
                  <th className="px-4 py-3">กลุ่มเรียน</th>
                  <th className="px-4 py-3">ครั้ง</th>
                  <th className="px-4 py-3">มา</th>
                  <th className="px-4 py-3">ขาด</th>
                  <th className="px-4 py-3">พบกลุ่ม</th>
                  <th className="px-4 py-3">ออนไลน์</th>
                  <th className="px-4 py-3">อัตรามา</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((row, index) => (
                  <tr key={row.student_id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold', AVATAR_TONES[index % AVATAR_TONES.length])} aria-hidden="true">
                          {studentInitials(row.full_name)}
                        </span>
                        <div className="min-w-0">
                          <b className="block truncate font-semibold text-foreground">{row.full_name}</b>
                          <small className="block tabular-nums text-xs text-muted-foreground">{row.student_id}</small>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-muted-foreground">{row.class_name || row.group_code || '-'}</td>
                    <td className="px-4 py-3.5 tabular-nums">{number(row.sessions)}</td>
                    <td className="px-4 py-3.5 tabular-nums font-medium text-emerald-700 dark:text-emerald-400">{number(row.present)}</td>
                    <td className="px-4 py-3.5 tabular-nums font-semibold text-destructive">{number(row.absent)}</td>
                    <td className="px-4 py-3.5 tabular-nums">{number(row.onsite)}</td>
                    <td className="px-4 py-3.5 tabular-nums">{number(row.online)}</td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <div className={cn('h-full rounded-full', row.rate >= 80 ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: `${Math.min(100, row.rate)}%` }} />
                        </div>
                        <Badge variant={row.rate >= 80 ? 'success' : 'warning'} className="tabular-nums">
                          {row.rate}% {row.rate < 80 ? 'เฝ้าระวัง' : ''}
                        </Badge>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty />
        )}
      </CardContent>
    </Card>
  )
}

function Empty() {
  return (
    <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed bg-muted/20 text-center">
      <div>
        <IconBadge tone="slate" size="lg" className="mx-auto">
          <Student size={24} weight="duotone" />
        </IconBadge>
        <b className="mt-3 block text-sm font-semibold">ยังไม่มีข้อมูลการเข้าเรียน</b>
        <p className="mt-1 text-xs text-muted-foreground">ข้อมูลจะปรากฏเมื่อบันทึกรายชื่อในรายการสอน</p>
      </div>
    </div>
  )
}
