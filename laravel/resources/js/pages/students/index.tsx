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
type Props = { items: Paginated<StudentItem>; filters: { q?: string; level?: string; term?: string | null }; error?: string | null; notice?: string | null; source: 'student_api' | 'local_attendance'; studentMeta?: { latest_term?: string | null; driver?: string } }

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

export default function Students({ items, filters, error, notice, source, studentMeta }: Props) {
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
          <Badge variant={source === 'student_api' ? 'success' : 'outline'} className="gap-2 px-3 py-1.5">
            {source === 'student_api' && <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />}
            <Database size={15} weight="duotone" />
            {source === 'student_api' ? 'Student API พร้อมใช้งาน' : 'ข้อมูลสำรองในระบบ'}
          </Badge>
        }
      />

      <div className="surface-elevated mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/85 bg-card px-4 py-3.5 text-sm sm:px-5">
        <div className="flex items-center gap-3">
          <IconBadge tone={source === 'student_api' ? 'emerald' : 'slate'} size="md">
            <Database size={19} weight="duotone" />
          </IconBadge>
          <div>
            <b className="text-foreground">{studentMeta?.driver === 'sdl' ? 'SDL School' : source === 'student_api' ? 'SENA Care เดิม' : 'บันทึกการเข้าเรียนในระบบ'}</b>
            <p className="text-xs text-muted-foreground">{studentMeta?.latest_term ? `ข้อมูลล่าสุดจากแหล่งข้อมูล: ภาคเรียน ${studentMeta.latest_term}` : 'เลือกภาคเรียนเพื่อแยกข้อมูลนักศึกษาให้ตรงกับบันทึก'}</p>
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={() => router.get('/students', { ...data, refresh: true }, { preserveState: true, replace: true })}>
          <ArrowClockwise size={15} weight="duotone" className="text-primary" />
          ดึงข้อมูลล่าสุด
        </Button>
      </div>

      <form onSubmit={submit} className="mb-5 flex flex-wrap items-end gap-3">
        <FormField label="ปีการศึกษา">
          <Input className="w-32" inputMode="numeric" maxLength={4} placeholder="2569" value={data.term.split('/')[1] || ''} onChange={(event) => setData({ ...data, term: `${data.term.split('/')[0] || '1'}/${event.target.value}` })} />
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
        <Button type="submit" variant="secondary">
          เลือกภาคเรียน
        </Button>
      </form>

      {(notice || error) && (
        <div
          className={`mb-5 flex items-start gap-3 rounded-2xl border p-4 text-sm ${error ? 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-100' : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-100'}`}
        >
          <WarningCircle size={20} weight="duotone" className="mt-0.5 shrink-0" />
          <span>{error || notice}</span>
        </div>
      )}

      <Card>
        <CardHeader className="gap-4">
          <div className="flex items-center justify-between gap-2">
            <CardTitle>รายชื่อนักศึกษา</CardTitle>
            <Badge variant="outline">{number(items.total)} รายการ</Badge>
          </div>
          <form onSubmit={submit} className="grid gap-4 rounded-2xl border border-border/75 bg-muted/30 p-4 md:grid-cols-[minmax(0,1fr)_240px_auto]">
            <FormField label="ค้นหา">
              <div className="relative">
                <MagnifyingGlass size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input value={data.q} onChange={(event) => setData({ ...data, q: event.target.value })} className="pl-10" placeholder="ชื่อ รหัสนักศึกษา หรือกลุ่มเรียน" />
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
            <div className="flex items-end gap-2">
              {(data.q || data.level !== 'all') && (
                <Button type="button" variant="ghost" onClick={() => router.get('/students')}>
                  ล้างค่า
                </Button>
              )}
              <Button type="submit" className="gap-1.5">
                <MagnifyingGlass size={15} weight="bold" />
                ค้นหา
              </Button>
            </div>
          </form>
        </CardHeader>
        <CardContent>
          {items.data.length ? (
            <>
              <div className="hidden overflow-x-auto rounded-xl border border-border/80 md:block">
                <table className="w-full min-w-[800px] text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                      <th className="px-4 py-3">นักศึกษา</th>
                      <th className="px-4 py-3">รหัสนักศึกษา</th>
                      <th className="px-4 py-3">ระดับชั้น</th>
                      <th className="px-4 py-3">กลุ่มเรียน</th>
                      <th className="px-4 py-3">รหัสกลุ่ม</th>
                      <th className="px-4 py-3">ครูผู้สอน</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {items.data.map((item, index) => (
                      <tr key={`${item.student_id}-${item.group_code}-${index}`} className="transition-colors hover:bg-muted/30">
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold', AVATAR_TONES[index % AVATAR_TONES.length])} aria-hidden="true">
                              {studentInitials(item.full_name)}
                            </span>
                            <b className="font-semibold text-foreground">{item.full_name || 'ข้อมูลกลุ่มเรียน'}</b>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 tabular-nums text-muted-foreground">{item.student_id || '-'}</td>
                        <td className="px-4 py-3.5">
                          <Badge variant={levelVariant(item.level_name || item.level)}>{item.level_name || item.level || '-'}</Badge>
                        </td>
                        <td className="px-4 py-3.5">{item.class_name || '-'}</td>
                        <td className="px-4 py-3.5 tabular-nums text-muted-foreground">{item.group_code || '-'}</td>
                        <td className="px-4 py-3.5 text-muted-foreground">{item.teachers?.map((teacher) => teacher.name).filter(Boolean).join(', ') || item.teacher_name || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 md:hidden">
                {items.data.map((item, index) => (
                  <article key={`${item.student_id}-${index}`} className="rounded-2xl border border-border/80 bg-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold', AVATAR_TONES[index % AVATAR_TONES.length])} aria-hidden="true">
                          {studentInitials(item.full_name)}
                        </span>
                        <div>
                          <b className="text-sm font-semibold">{item.full_name || 'ข้อมูลกลุ่มเรียน'}</b>
                          <p className="tabular-nums text-xs text-muted-foreground">{item.student_id || 'ไม่ระบุรหัส'}</p>
                        </div>
                      </div>
                      <Badge variant={levelVariant(item.level_name || item.level)}>{item.level_name || item.level || '-'}</Badge>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">กลุ่มเรียน</dt>
                        <dd className="font-medium">{item.class_name || '-'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">รหัสกลุ่ม</dt>
                        <dd className="tabular-nums">{item.group_code || '-'}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-xs text-muted-foreground">ครูผู้สอน</dt>
                        <dd>{item.teachers?.map((teacher) => teacher.name).filter(Boolean).join(', ') || item.teacher_name || '-'}</dd>
                      </div>
                    </dl>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <div className="grid min-h-56 place-items-center rounded-2xl border border-dashed bg-muted/20 text-center">
              <div>
                <IconBadge tone="slate" size="lg" className="mx-auto">
                  <Student size={24} weight="duotone" />
                </IconBadge>
                <b className="mt-3 block text-sm font-semibold">ไม่พบข้อมูลนักศึกษา</b>
                <p className="mt-1 text-xs text-muted-foreground">เปลี่ยนคำค้นหา ระดับชั้น หรือติดต่อผู้ดูแลระบบ</p>
              </div>
            </div>
          )}
          {items.last_page > 1 && (
            <nav className="mt-5 flex flex-wrap justify-center gap-1">
              {items.links.map((link, index) =>
                link.url ? (
                  <Button key={index} asChild variant={link.active ? 'default' : 'outline'} size="sm" className="rounded-xl">
                    <Link href={link.url} preserveScroll dangerouslySetInnerHTML={{ __html: link.label }} />
                  </Button>
                ) : (
                  <Button key={index} variant="outline" size="sm" disabled className="rounded-xl" dangerouslySetInnerHTML={{ __html: link.label }} />
                ),
              )}
            </nav>
          )}
        </CardContent>
      </Card>
    </AppShell>
  )
}
