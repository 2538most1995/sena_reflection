import { useEffect, useState } from 'react'
import { appUrl } from '@/lib/app-url'
import { appRouter as router } from '@/lib/app-router'
import { AppLink as Link } from '@/components/app-link'
import { ActivityImage } from '@/components/activity-image'
import { BackLink } from '@/components/back-link'
import { Head, usePage } from '@inertiajs/react'
import { ArrowLeft, FileText, ImageSquare, NotePencil, Printer, Student, Trash } from '@phosphor-icons/react'
import { AppShell, PageHeader } from '@/components/app-shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { number, thaiDate } from '@/lib/utils'
import type { RecordRow, SharedProps } from '@/types'

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-xl border border-border/60 bg-muted/30 p-3.5"><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="mt-1 text-sm font-semibold text-foreground">{value || '-'}</dd></div>
}

export default function Show({ record }: { record: RecordRow }) {
  const [deleting, setDeleting] = useState(false)
  const { auth } = usePage<SharedProps>().props
  const canDelete = auth.user?.role === 'district' || record.tambon === auth.user?.tambon

  const handleDelete = () => {
    if (!window.confirm(`ยืนยันการลบบันทึกหลังสอน "${record.subject}" (สัปดาห์ที่ ${record.week})?\n\nข้อมูลการสอน การเข้าเรียน และรูปภาพของบันทึกนี้จะถูกลบออกทั้งหมด`)) {
      return
    }
    setDeleting(true)
    router.delete(`/records/${record.id}`, {
      onFinish: () => setDeleting(false),
    })
  }

  useEffect(() => {
    if (window.location.hash === '#activity-images') document.getElementById('activity-images')?.scrollIntoView({ block: 'start' })
  }, [record.id])
  return <AppShell>
    <Head title={`รายละเอียด ${record.subject}`} />
    <PageHeader title={record.subject} description={`สัปดาห์ ${record.week} | ${record.level} | ${record.tambon_relation?.name || record.tambon}`} action={<div className="flex flex-wrap gap-2"><Button asChild variant="outline"><BackLink href="/"><ArrowLeft size={17} />กลับรายการ</BackLink></Button><Button asChild variant="secondary"><Link href={appUrl(`/records/${record.id}/edit`)}><NotePencil size={17} />แก้ไขข้อมูล</Link></Button><Button asChild><Link href={appUrl(`/records/${record.id}/document`)}><FileText size={18} weight="fill" />จัดเอกสารก่อนพิมพ์</Link></Button><Button asChild variant="outline"><a href={appUrl(`/records/${record.id}/browser-print`)} rel="noreferrer"><Printer size={18} />พิมพ์ / บันทึก PDF</a></Button>{canDelete && <Button type="button" variant="outline" className="text-destructive hover:bg-destructive hover:text-destructive-foreground hover:border-destructive" disabled={deleting} onClick={handleDelete} title="ลบบันทึกหลังสอน"><Trash size={17} />ลบบันทึก</Button>}</div>} />
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,.6fr)]">
      <div className="grid gap-6">
        <Card><CardHeader className="flex-row items-center justify-between"><CardTitle>รายละเอียดการสอน</CardTitle><Badge>{record.level}</Badge></CardHeader><CardContent><dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Detail label="ปี / ภาคเรียน" value={`${record.year} / ${record.semester}`} /><Detail label="สัปดาห์ / วันที่" value={`${record.week} / ${thaiDate(record.date)}`} /><Detail label="รหัสวิชา" value={record.subject_code} /><Detail label="กลุ่มเรียน" value={record.class_name || record.class_group_code} /><Detail label="ผู้เรียนทั้งหมด" value={`${number(record.total)} คน`} /><Detail label="มาเรียน" value={`${number(record.present)} คน`} /><Detail label="ขาดเรียน" value={`${number(record.total - record.present)} คน`} /><Detail label="รูปภาพ" value={`${record.images?.length || 0} รูป`} /></dl></CardContent></Card>
        <Card><CardHeader><CardTitle>บันทึกหลังการสอน</CardTitle></CardHeader><CardContent className="grid gap-4"><section className="rounded-xl border p-5"><h3 className="font-semibold">ผลการจัดการเรียนรู้</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{record.result || 'ไม่ได้ระบุ'}</p></section><div className="grid gap-4 md:grid-cols-2"><section className="rounded-xl border p-5"><h3 className="font-semibold">ปัญหาและอุปสรรค</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{record.problem || 'ไม่ได้ระบุ'}</p></section><section className="rounded-xl border p-5"><h3 className="font-semibold">ข้อเสนอแนะ</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{record.suggestion || 'ไม่ได้ระบุ'}</p></section></div></CardContent></Card>
      </div>
      <Card id="activity-images" className="h-fit scroll-mt-24"><CardHeader className="flex-row items-center justify-between"><CardTitle>รูปกิจกรรม</CardTitle><IconBadge tone="indigo" size="sm"><ImageSquare size={17} weight="duotone" /></IconBadge></CardHeader><CardContent>{record.images?.length ? <div className="grid grid-cols-2 gap-3">{record.images.map((image, index) => <ActivityImage key={image.view_url || `${image.file_path}-${index}`} recordId={record.id} image={image} index={index} />)}</div> : <div className="grid min-h-40 place-items-center rounded-2xl border border-dashed text-center text-sm text-muted-foreground">ยังไม่มีรูปภาพประกอบ</div>}</CardContent></Card>
    </div>
    <Card className="mt-6"><CardHeader className="flex-row items-center justify-between"><CardTitle>รายชื่อนักศึกษา</CardTitle><Badge variant="outline" className="gap-1.5"><Student size={15} weight="duotone" className="text-primary" />{number(record.attendance?.length || 0)} คน</Badge></CardHeader><CardContent>{record.attendance?.length ? <div className="overflow-x-auto rounded-xl border border-border/80"><table className="w-full min-w-[700px] text-sm"><thead><tr className="border-b bg-muted/40 text-left text-xs font-semibold text-muted-foreground"><th className="px-4 py-3">รหัสนักศึกษา</th><th className="px-4 py-3">ชื่อ-สกุล</th><th className="px-4 py-3">กลุ่มเรียน</th><th className="px-4 py-3">สถานะ</th><th className="px-4 py-3">รูปแบบเรียน</th></tr></thead><tbody className="divide-y divide-border/60">{record.attendance.map((student) => <tr key={student.student_id} className="transition-colors hover:bg-muted/25"><td className="px-4 py-3 tabular-nums">{student.student_id}</td><td className="px-4 py-3 font-medium">{student.full_name}</td><td className="px-4 py-3 text-muted-foreground">{student.class_name || student.group_code || '-'}</td><td className="px-4 py-3"><Badge variant={student.present ? 'success' : 'outline'}>{student.present ? 'มาเรียน' : 'ขาดเรียน'}</Badge></td><td className="px-4 py-3">{student.learning_method || '-'}</td></tr>)}</tbody></table></div> : <div className="grid min-h-40 place-items-center rounded-2xl border border-dashed text-center"><div><IconBadge tone="slate" size="md" className="mx-auto"><Student size={20} weight="duotone" /></IconBadge><b className="mt-3 block text-sm">ยังไม่มีรายชื่อการเข้าเรียน</b><p className="mt-1 text-xs text-muted-foreground">เพิ่มรายชื่อได้จากหน้าแก้ไขบันทึก</p></div></div>}</CardContent></Card>
  </AppShell>
}
