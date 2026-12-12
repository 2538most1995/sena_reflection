import { AppLink } from '@/components/app-link'
import { Archive, CalendarDots, ClockCounterClockwise, ArrowUUpLeft } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'

export type ActiveAcademicTerm = { term: string; year: string; semester: string; source: string; notice: string | null }

export function AcademicTermNotice({ active, filters, district = false, olderCount = 0, currentUrl = '/' }: {
  active: ActiveAcademicTerm; filters: { year?: string; semester?: string; scope?: string }; district?: boolean; olderCount?: number; currentUrl?: string
}) {
  const history = filters.scope === 'all' || filters.year !== active.year || filters.semester !== active.semester
  return <section aria-label="ภาคเรียนที่กำลังใช้งาน" className="surface-elevated mb-5 rounded-2xl border border-border/85 bg-card p-3.5 sm:p-4">
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <IconBadge tone={history ? 'amber' : 'blue'} size="sm" className="mt-0.5">
          <CalendarDots size={16} weight="duotone" />
        </IconBadge>
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold text-foreground">{history ? 'กำลังดูข้อมูลย้อนหลังตามตัวกรอง' : `ภาคเรียนปัจจุบัน ${active.term}`}</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">{active.source === 'sdl' ? `ภาคเรียนล่าสุดที่ตรวจพบจาก SDL School: ${active.term}` : active.notice}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {history && <Button asChild size="sm" variant="outline"><AppLink href={currentUrl}><ArrowUUpLeft size={13} weight="bold" />กลับภาคเรียนปัจจุบัน</AppLink></Button>}
        <Button asChild size="sm" variant="outline"><AppLink href="/teaching-drafts/manage"><ClockCounterClockwise size={14} weight="duotone" className="text-primary" />จัดการร่างของฉัน</AppLink></Button>
      </div>
    </div>
    {district && olderCount > 0 && (
      <div className="mt-3 flex flex-col gap-2.5 border-t border-border/75 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[11.5px] text-muted-foreground">ยังมีข้อมูลภาคเรียนก่อน {olderCount.toLocaleString('th-TH')} บันทึกอยู่บนเซิร์ฟเวอร์ สำรองและดาวน์โหลด ZIP แล้วล้างข้อมูลเพื่อคืนพื้นที่ได้</p>
        <Button asChild size="sm" variant="secondary" className="shrink-0 font-semibold text-primary">
          <AppLink href="/admin/semester-backups"><Archive size={14} weight="duotone" />สำรองและปิดภาคเรียนเก่า</AppLink>
        </Button>
      </div>
    )}
  </section>
}
