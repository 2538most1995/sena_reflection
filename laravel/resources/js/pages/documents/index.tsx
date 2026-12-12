import { Head } from '@inertiajs/react'
import { FilePlus2, FileText, Search, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { AppShell, PageHeader } from '@/components/app-shell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { AppLink } from '@/components/app-link'
import { appRouter } from '@/lib/app-router'
import { appUrl } from '@/lib/app-url'
import { actionAlert } from '@/lib/action-alert'
import { documentRequest } from '@/lib/document-api'
import type { WebDocument } from '@/lib/document-model'

type Entry = Pick<WebDocument, 'id' | 'title' | 'revision' | 'updatedAt'> & { bound?: boolean }
export default function DocumentsIndex({ documents: initial }: { documents: Entry[] }) {
  const [documents, setDocuments] = useState(initial)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const busyRef = useRef(false)
  const create = async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    const alertId = actionAlert.loading('กำลังสร้างเอกสาร', 'กำลังเตรียมเอกสารฉบับใหม่ให้คุณ')
    try {
      const result = await documentRequest<{ document: WebDocument }>('/api/documents', { method: 'POST', body: JSON.stringify({ title: 'เอกสารไม่มีชื่อ' }) })
      actionAlert.success('สร้างเอกสารแล้ว', 'เอกสารฉบับใหม่พร้อมให้แก้ไข', alertId)
      appRouter.visit(`/documents/${result.document.id}/edit`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'สร้างเอกสารไม่สำเร็จ'
      busyRef.current = false
      setError(message)
      setBusy(false)
      actionAlert.error('สร้างเอกสารไม่สำเร็จ', message, alertId)
    }
  }
  const remove = async (id: string) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    const alertId = actionAlert.loading('กำลังลบเอกสาร', 'กำลังลบเอกสารที่คุณเลือก')
    try {
      await documentRequest(`/api/documents/${id}`, { method: 'DELETE' })
      setDocuments((current) => current.filter((entry) => entry.id !== id))
      setPendingDelete(null)
      actionAlert.success('ลบเอกสารแล้ว', 'นำเอกสารออกจากรายการเรียบร้อย', alertId)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ลบเอกสารไม่สำเร็จ'
      setError(message)
      actionAlert.error('ลบเอกสารไม่สำเร็จ', message, alertId)
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  return (
    <AppShell>
      <Head title="เอกสาร" />
      <PageHeader
        title="เอกสารของคุณ"
        description="สร้าง จัดหน้า และพิมพ์เอกสาร พร้อมบันทึกอัตโนมัติและประวัติรุ่น"
        action={
          <Button onClick={create} disabled={busy}>
            <FilePlus2 size={17} />
            {busy ? 'กำลังดำเนินการ…' : 'เอกสารใหม่'}
          </Button>
        }
      />
      {error && (
        <p role="alert" className="mb-4 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="relative mb-6 max-w-md">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input aria-label="ค้นหาเอกสาร" placeholder="ค้นหาชื่อเอกสาร" className="pl-10" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {documents.length === 0 ? (
        <div className="rounded-3xl border border-dashed bg-muted/25 p-14 text-center">
          <IconBadge tone="blue" size="lg" className="mx-auto mb-4">
            <FileText size={24} />
          </IconBadge>
          <h2 className="text-lg font-semibold">เริ่มเอกสารฉบับแรก</h2>
          <p className="mt-2 text-sm text-muted-foreground">สร้างเอกสารเปล่า หรือนำเข้าจากหน้า “จัดเอกสารก่อนพิมพ์” ของบันทึกหลังสอน</p>
          <Button className="mt-5" disabled={busy} onClick={create}>
            <FilePlus2 size={17} />
            สร้างเอกสาร
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {documents
            .filter((entry) => entry.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
            .map((entry) => (
              <article key={entry.id} className="surface-elevated group flex flex-col rounded-2xl border border-border/85 bg-card p-4 transition-all duration-150 hover:border-primary/35">
                <AppLink href={appUrl(`/documents/${entry.id}/edit`)} className="focus-ring block rounded-xl">
                  <div className="mb-4 grid h-32 place-items-center rounded-xl border border-border/70 bg-gradient-to-b from-slate-50 to-slate-100/70 p-3 dark:from-slate-900/60 dark:to-slate-800/40">
                    <div className="flex h-24 w-18 flex-col gap-1.5 rounded-md border border-border/80 bg-card p-2.5 shadow-xs transition-transform duration-150 group-hover:-translate-y-0.5">
                      <span className="h-1.5 w-8 rounded-full bg-blue-600/80" />
                      <span className="h-1 w-full rounded-full bg-muted-foreground/25" />
                      <span className="h-1 w-10/12 rounded-full bg-muted-foreground/20" />
                      <span className="h-1 w-9/12 rounded-full bg-muted-foreground/20" />
                      <span className="mt-auto h-5 w-full rounded-xs bg-blue-50/90 dark:bg-blue-950/50" />
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="truncate text-sm font-semibold text-foreground">{entry.title}</h2>
                    <Badge variant="outline" className="shrink-0 text-[10px]">
                      รุ่น {entry.revision}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">{new Date(entry.updatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                </AppLink>
                <div className="mt-4 flex items-center justify-end gap-2 border-t border-border/60 pt-3">
                  {entry.bound ? (
                    <Badge variant="default" className="mr-auto text-[11px]">
                      เอกสารผูกบันทึกหลังสอน
                    </Badge>
                  ) : pendingDelete === entry.id ? (
                    <>
                      <span className="mr-auto text-xs text-destructive">ลบเอกสาร?</span>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPendingDelete(null)}>
                        ยกเลิก
                      </Button>
                      <Button size="sm" variant="destructive" disabled={busy} onClick={() => remove(entry.id)}>
                        ลบ
                      </Button>
                    </>
                  ) : (
                    <Button size="icon" variant="ghost" className="size-8 rounded-lg text-muted-foreground hover:text-destructive" aria-label={`ลบ ${entry.title}`} disabled={busy} onClick={() => setPendingDelete(entry.id)}>
                      <Trash2 size={15} />
                    </Button>
                  )}
                </div>
              </article>
            ))}
        </div>
      )}
    </AppShell>
  )
}
