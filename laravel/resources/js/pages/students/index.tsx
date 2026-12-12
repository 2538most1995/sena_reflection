import { AppLink as Link } from '@/components/app-link'
import { appRouter as router } from '@/lib/app-router'
import { Head } from '@inertiajs/react'
import { ArrowClockwise, Database, MagnifyingGlass, Student, WarningCircle } from '@phosphor-icons/react'
import { FormEvent, useState } from 'react'
import { AppShell, PageHeader } from '@/components/app-shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { FormField } from '@/components/form-field'
import { cn, number } from '@/lib/utils'
import type { Paginated } from '@/types'

type StudentItem = { student_id: string; full_name: string; level: string; level_name: string; class_name: string; group_code: string; teacher_name: string; teachers: { name: string; username?: string }[] }
type Props = { items: Paginated<StudentItem>; filters: { q?: string; level?: string; term?: string | null }; error?: string | null; notice?: string | null; source: 'student_api' | 'local_attendance'; studentMeta?: { stale?: boolean; latest_term?: string | null; driver?: string } }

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

function levelVariant(name?: string | null): 'default' | 'indigo' | 'success' | 'secondary' {
  if (name?.includes('ประถม')) return 'default'
  if (name?.includes('ตอนต้น') || name === '2') return 'indigo'
  if (name?.includes('ตอนปลาย') || name === '3') return 'success'
  return 'secondary'
}

function shortLevel(name?: string | null): string {
  if (!name) return '-'
  if (name.includes('ประถม')) return 'ประถม'
  if (name.includes('ตอนต้น') || name === '2') return 'ม.ต้น'
  if (name.includes('ตอนปลาย') || name === '3') return 'ม.ปลาย'
  return name
}

export default function Students({ items, filters, error, notice, source, studentMeta }: Props) {
  const liveSource = source === 'student_api' && !studentMeta?.stale
  const [data, setData] = useState({ q: filters.q || '', level: filters.level || 'all', term: filters.term || '' })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    router.get('/students', data, { preserveState: true, replace: true })
  }
  return (
    <AppShell>
      <Head title="ข้อมูลนักศึกษา" />
      <PageHeader
        title="ข้อมูลนักศึกษา"
        description="ค้นหานักศึกษา กลุ่มเรียน ระดับชั้น และครูผู้สอนตามสิทธิ์บัญชี"
        action={
          <Badge variant={liveSource ? 'success' : 'outline'} className="gap-1.5 px-2.5 py-1">
            {liveSource && <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />}
            <Database size={14} weight="duotone" />
            {liveSource ? 'Student API พร้อมใช้งาน' : studentMeta?.stale ? 'ข้อมูลที่ดึงไว้ก่อนหน้า' : 'ข้อมูลสำรองในระบบ'}
          </Badge>
        }
      />

      <div className="surface-elevated mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border/85 bg-card px-4 py-3 text-xs sm:px-5">
        <div className="flex items-center gap-2.5">
          <IconBadge tone={source === 'student_api' ? 'emerald' : 'slate'} size="sm">
            <Database size={16} weight="duotone" />
          </IconBadge>
          <div>
            <b className="text-[13px] text-foreground">{studentMeta?.driver === 'sdl' ? 'SDL School' : source === 'student_api' ? 'SENA Care เดิม' : 'บันทึกการเข้าเรียนในระบบ'}</b>
            <p className="text-[11px] text-muted-foreground">{studentMeta?.latest_term ? `ข้อมูลล่าสุดจากแหล่งข้อมูล: ภาคเรียน ${studentMeta.latest_term}` : 'เลือกภาคเรียนเพื่อแยกข้อมูลนักศึกษาให้ตรงกับบันทึก'}</p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => router.get('/students', { ...data, refresh: 1 }, { preserveState: true, replace: true })}>
          <ArrowClockwise size={14} weight="duotone" className="text-primary" />
          ดึงข้อมูลล่าสุด
        </Button>
      </div>

      <form onSubmit={submit} className="mb-4 flex flex-wrap items-end gap-2.5">
        <FormField label="ปีการศึกษา">
          <Input className="w-28" inputMode="numeric" maxLength={4} placeholder="2569" value={data.term.split('/')[1] || ''} onChange={(event) => setData({ ...data, term: `${data.term.split('/')[0] || '1'}/${event.target.value}` })} />
        </FormField>
        <FormField label="ภาคเรียน">
          <NativeSelect value={data.term.split('/')[0] || ''} onChange={(event) => setData({ ...data, term: event.target.value ? `${event.target.value}/${data.term.split('/')[1] || new Date().getFullYear() + 543}` : '' })}>
            <option value="">ล่าสุดจาก API</option>
            {['1', '2', '3'].map((term) => (
              <option key={term} value={term}>
                ภาคเรียน {term}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <Button type="submit" variant="secondary" size="sm">
          เลือกภาคเรียน
        </Button>
      </form>

      {(notice || error) && (
        <div
          className={`mb-4 flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs ${error ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-100' : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100'}`}
        >
          <WarningCircle size={18} weight="duotone" className="mt-0.5 shrink-0" />
          <span>{error || notice}</span>
        </div>
      )}

      <Card>
        <CardHeader className="gap-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle>รายชื่อนักศึกษา</CardTitle>
            <Badge variant="outline">{number(items.total)} รายการ</Badge>
          </div>
          <form onSubmit={submit} className="grid gap-3 rounded-xl border border-border/75 bg-muted/30 p-3 md:grid-cols-[minmax(0,1fr)_200px_auto]">
            <FormField label="ค้นหา">
              <div className="relative">
                <MagnifyingGlass size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input value={data.q} onChange={(event) => setData({ ...data, q: event.target.value })} className="pl-8" placeholder="ชื่อ รหัสนักศึกษา หรือกลุ่มเรียน" />
              </div>
            </FormField>
            <FormField label="ระดับชั้น">
              <NativeSelect value={data.level} onChange={(event) => setData({ ...data, level: event.target.value })}>
                <option value="all">ทุกระดับ</option>
                <option value="1">ประถมศึกษา</option>
                <option value="2">มัธยมศึกษาตอนต้น</option>
                <option value="3">มัธยมศึกษาตอนปลาย</option>
              </NativeSelect>
            </FormField>
            <div className="flex items-end gap-1.5">
              {(data.q || data.level !== 'all') && (
                <Button type="button" variant="ghost" size="sm" onClick={() => router.get('/students')}>
                  ล้างค่า
                </Button>
              )}
              <Button type="submit" size="sm" className="gap-1.5">
                <MagnifyingGlass size={14} weight="bold" />
                ค้นหา
              </Button>
            </div>
          </form>
        </CardHeader>
        <CardContent>
          {items.data.length ? (
            <>
              <div className="hidden overflow-hidden rounded-xl border border-border/80 md:block">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-[11px] font-semibold text-muted-foreground">
                      <th className="px-3 py-2.5">นักศึกษา</th>
                      <th className="whitespace-nowrap px-2.5 py-2.5">ระดับชั้น</th>
                      <th className="px-2.5 py-2.5">กลุ่มเรียน</th>
                      <th className="hidden whitespace-nowrap px-2.5 py-2.5 xl:table-cell">รหัสกลุ่ม</th>
                      <th className="px-3 py-2.5">ครูผู้สอน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {items.data.map((item, index) => {
                      const fullLevel = item.level_name || item.level || '-'
                      const teacherText = item.teachers?.map((teacher) => teacher.name).filter(Boolean).join(', ') || item.teacher_name || '-'
                      return (
                        <tr key={`${item.student_id}-${item.group_code}-${index}`} className="transition-colors hover:bg-muted/30">
                          <td className="max-w-[220px] px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold', AVATAR_TONES[index % AVATAR_TONES.length])} aria-hidden="true">
                                {studentInitials(item.full_name)}
                              </span>
                              <div className="min-w-0">
                                <b className="block truncate font-semibold text-foreground" title={item.full_name || 'ข้อมูลกลุ่มเรียน'}>
                                  {item.full_name || 'ข้อมูลกลุ่มเรียน'}
                                </b>
                                <small className="block truncate tabular-nums text-[10.5px] text-muted-foreground">{item.student_id || '-'}</small>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2.5">
                            <Badge variant={levelVariant(fullLevel)} title={fullLevel}>
                              {shortLevel(fullLevel)}
                            </Badge>
                          </td>
                          <td className="max-w-[180px] px-2.5 py-2.5">
                            <span className="block truncate text-foreground" title={item.class_name || '-'}>
                              {item.class_name || '-'}
                            </span>
                            <small className="block truncate tabular-nums text-[10px] text-muted-foreground xl:hidden">{item.group_code || '-'}</small>
                          </td>
                          <td className="hidden whitespace-nowrap px-2.5 py-2.5 tabular-nums text-muted-foreground xl:table-cell">{item.group_code || '-'}</td>
                          <td className="max-w-[180px] truncate px-3 py-2.5 text-muted-foreground" title={teacherText}>
                            {teacherText}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-2.5 md:hidden">
                {items.data.map((item, index) => {
                  const fullLevel = item.level_name || item.level || '-'
                  return (
                    <article key={`${item.student_id}-${index}`} className="rounded-xl border border-border/80 bg-card p-3.5">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-bold', AVATAR_TONES[index % AVATAR_TONES.length])} aria-hidden="true">
                            {studentInitials(item.full_name)}
                          </span>
                          <div className="min-w-0">
                            <b className="block truncate text-xs font-semibold">{item.full_name || 'ข้อมูลกลุ่มเรียน'}</b>
                            <p className="truncate tabular-nums text-[11px] text-muted-foreground">{item.student_id || 'ไม่ระบุรหัส'}</p>
                          </div>
                        </div>
                        <Badge variant={levelVariant(fullLevel)} title={fullLevel}>
                          {shortLevel(fullLevel)}
                        </Badge>
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-2.5 border-t border-border/60 pt-2.5 text-xs">
                        <div className="min-w-0">
                          <dt className="text-[10.5px] text-muted-foreground">กลุ่มเรียน</dt>
                          <dd className="truncate font-medium">{item.class_name || '-'}</dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[10.5px] text-muted-foreground">รหัสกลุ่ม</dt>
                          <dd className="truncate tabular-nums">{item.group_code || '-'}</dd>
                        </div>
                        <div className="col-span-2 min-w-0">
                          <dt className="text-[10.5px] text-muted-foreground">ครูผู้สอน</dt>
                          <dd className="truncate">{item.teachers?.map((teacher) => teacher.name).filter(Boolean).join(', ') || item.teacher_name || '-'}</dd>
                        </div>
                      </dl>
                    </article>
                  )
                })}
              </div>
            </>
          ) : (
            <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed bg-muted/20 text-center">
              <div>
                <IconBadge tone="slate" size="md" className="mx-auto">
                  <Student size={20} weight="duotone" />
                </IconBadge>
                <b className="mt-2.5 block text-xs font-semibold sm:text-sm">ไม่พบข้อมูลนักศึกษา</b>
                <p className="mt-0.5 text-[11px] text-muted-foreground">เปลี่ยนคำค้นหา ระดับชั้น หรือติดต่อผู้ดูแลระบบ</p>
              </div>
            </div>
          )}
          {items.last_page > 1 && (
            <nav className="mt-4 flex flex-wrap justify-center gap-1">
              {items.links.map((link, index) =>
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
        </CardContent>
      </Card>
    </AppShell>
  )
}
