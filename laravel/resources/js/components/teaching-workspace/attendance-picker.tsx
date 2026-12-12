import { Check, MagnifyingGlass, Student, UsersThree, WarningCircle } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import type { LevelCode, WorkspaceAttendanceRow, WorkspaceLoadState } from './types'
import { attendanceRowIssues } from './review-state'

type Props = {
  rows: WorkspaceAttendanceRow[]
  levelCode: LevelCode
  groupCode: string | string[]
  state: WorkspaceLoadState
  onReload: () => void
  onChange: (rows: WorkspaceAttendanceRow[]) => void
}

export function AttendancePicker({ rows, levelCode, groupCode, state, onChange, onReload }: Props) {
  const [search, setSearch] = useState('')
  const [editingRows, setEditingRows] = useState<Set<number>>(new Set())
  const issues = attendanceRowIssues(rows, groupCode)
  useEffect(() => {
    const focus = (event: Event) => {
      if ((event as CustomEvent<{ level: LevelCode }>).detail?.level === levelCode) setSearch('')
    }
    window.addEventListener('sena-workspace-attendance-focus', focus)
    return () => window.removeEventListener('sena-workspace-attendance-focus', focus)
  }, [levelCode])
  const normalizedSearch = (search || '').trim().toLocaleLowerCase('th')
  const visibleRows = useMemo(
    () =>
      rows.map((row, index) => ({ row, index })).filter(({ row }) => {
        if (!normalizedSearch) return true
        return `${row.student_id} ${row.full_name} ${row.group_code} ${row.class_name}`.toLocaleLowerCase('th').includes(normalizedSearch)
      }),
    [normalizedSearch, rows],
  )
  const selected = rows.filter((row) => row.present).length
  const absent = rows.length - selected

  const updateRow = (index: number, patch: Partial<WorkspaceAttendanceRow>) => {
    onChange(rows.map((row, current) => (current === index ? { ...row, ...patch } : row)))
  }

  const setEveryonePresent = () => {
    if (!window.confirm(`ยืนยันว่าตรวจรายชื่อแล้ว และนักศึกษาทั้ง ${rows.length} คนมาเรียนทั้งหมด`)) return
    onChange(rows.map((row) => ({ ...row, present: true, learning_method: row.learning_method || 'พบกลุ่ม' })))
  }

  if (state.loading) {
    return (
      <div className="grid gap-2" aria-label="กำลังโหลดรายชื่อนักศึกษา">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-12 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    )
  }

  if (state.error && !rows.length) {
    return (
      <div className="rounded-2xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">
        <div className="flex items-start gap-2">
          <WarningCircle size={19} weight="duotone" className="mt-0.5 shrink-0" />
          <span>{state.error}</span>
        </div>
      </div>
    )
  }

  if (!rows.length) {
    return (
      <div className="grid min-h-40 place-items-center rounded-2xl border border-dashed border-border bg-muted/20 px-5 text-center">
        <div>
          <IconBadge tone="slate" size="md" className="mx-auto">
            <Student size={20} weight="duotone" />
          </IconBadge>
          <p className="mt-2.5 text-sm font-medium text-foreground">ยังไม่มีรายชื่อ</p>
          <p className="mt-1 text-xs text-muted-foreground">เลือกกลุ่มเรียนเพื่อโหลดรายชื่อจากระบบกลาง</p>
        </div>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
      {state.error && (
        <div role="alert" className="border-b bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          {state.error} ใช้รายชื่อที่บันทึกไว้ด้านล่างต่อได้
        </div>
      )}
      <div className="grid gap-3 border-b border-border/75 bg-muted/25 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <UsersThree size={18} weight="duotone" className="text-primary" />
            <b className="text-sm tabular-nums text-foreground">
              มาเรียน {selected} จาก {rows.length} คน
            </b>
            <Badge variant="success" className="tabular-nums">
              มา {selected}
            </Badge>
            <Badge variant={absent > 0 ? 'danger' : 'outline'} className="tabular-nums">
              ขาด {absent}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button type="button" variant="outline" size="sm" className="h-8 rounded-xl text-xs" onClick={setEveryonePresent}>
              เลือกมาเรียนทั้งหมด
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-xl text-xs text-muted-foreground hover:text-foreground"
              onClick={() => onChange(rows.map((row) => ({ ...row, present: false, learning_method: null })))}
            >
              ทำเครื่องหมายขาดทั้งหมด
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">กดสลับ พบกลุ่ม / ออนไลน์ / ขาด ได้ทันที ระบบเก็บร่างอัตโนมัติ</p>
          <div className="relative sm:w-64">
            <MagnifyingGlass size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} className="h-9 pl-9 text-xs" placeholder="ค้นหาชื่อหรือรหัสนักศึกษา" aria-label="ค้นหารายชื่อนักศึกษา" />
          </div>
        </div>
      </div>

      <div className="max-h-[440px] divide-y divide-border/50 overflow-y-auto p-2">
        {visibleRows.length ? (
          visibleRows.map(({ row, index }) => {
            const rowIssues = issues.filter((issue) => issue.index === index)
            const identityIssue = rowIssues.some((issue) => issue.field === 'student_id' || issue.field === 'full_name')
            const methodIssue = rowIssues.some((issue) => issue.field === 'learning_method')
            const legacyMethod = Boolean(row.learning_method && !['พบกลุ่ม', 'ออนไลน์'].includes(row.learning_method))
            const editing = identityIssue || editingRows.has(index)
            const description = `attendance-${levelCode}-${index}-issues`
            const isOnsite = row.present && (row.learning_method || 'พบกลุ่ม') === 'พบกลุ่ม'
            const isOnline = row.present && row.learning_method === 'ออนไลน์'
            const isAbsent = !row.present

            return (
              <div
                key={index}
                className={cn(
                  'grid gap-2.5 rounded-xl px-2.5 py-2.5 transition-colors sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center',
                  rowIssues.length ? 'border border-destructive/30 bg-destructive/5' : row.present ? 'bg-blue-50/45 dark:bg-blue-950/25' : 'hover:bg-muted/35',
                )}
              >
                <label className="focus-within:ring-ring flex min-w-0 cursor-pointer items-center gap-3 rounded-lg focus-within:ring-2">
                  <input
                    data-workspace-field={`attendance.${index}.present`}
                    type="checkbox"
                    checked={row.present}
                    onChange={(event) => updateRow(index, { present: event.target.checked, learning_method: event.target.checked ? row.learning_method || 'พบกลุ่ม' : null })}
                    className="size-4 cursor-pointer rounded accent-primary"
                  />
                  <span
                    className={cn(
                      'grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums',
                      row.present
                        ? 'bg-blue-100/90 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <b className="block truncate text-xs font-medium text-foreground sm:text-[13px]">{row.full_name || 'ยังไม่มีชื่อผู้เรียน'}</b>
                    <small className="block truncate text-[11px] tabular-nums text-muted-foreground">{row.student_id || 'ยังไม่มีรหัสนักศึกษา'}</small>
                    {Array.isArray(groupCode) && groupCode.length > 1 && (
                      <small className="block truncate text-[10.5px] text-muted-foreground">
                        {row.class_name || row.group_code} ({row.group_code})
                      </small>
                    )}
                  </span>
                  {row.present && <Check size={16} className="ml-auto shrink-0 text-primary sm:hidden" weight="bold" />}
                </label>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {legacyMethod || methodIssue ? (
                    <NativeSelect
                      data-workspace-field={`attendance.${index}.learning_method`}
                      aria-label={`วิธีเรียนของ ${row.full_name || `ลำดับ ${index + 1}`}`}
                      aria-invalid={methodIssue}
                      aria-describedby={rowIssues.length ? description : undefined}
                      value={row.learning_method || 'พบกลุ่ม'}
                      disabled={!row.present}
                      onChange={(event) => updateRow(index, { learning_method: event.target.value })}
                      className="h-9 min-w-28 text-xs"
                    >
                      {legacyMethod && (
                        <option value={row.learning_method || ''} disabled>
                          ค่าเดิม: {row.learning_method}
                        </option>
                      )}
                      <option value="พบกลุ่ม">พบกลุ่ม</option>
                      <option value="ออนไลน์">ออนไลน์</option>
                    </NativeSelect>
                  ) : (
                    <div
                      role="group"
                      aria-label={`สถานะและวิธีเรียนของ ${row.full_name || `ลำดับ ${index + 1}`}`}
                      className="inline-grid grid-cols-3 rounded-xl border border-border/80 bg-muted/50 p-0.5 text-[11px]"
                    >
                      <button
                        type="button"
                        data-workspace-field={`attendance.${index}.learning_method`}
                        aria-pressed={isOnsite}
                        onClick={() => updateRow(index, { present: true, learning_method: 'พบกลุ่ม' })}
                        className={cn(
                          'focus-ring cursor-pointer whitespace-nowrap rounded-lg px-2 py-1 font-medium transition-all',
                          isOnsite ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        พบกลุ่ม
                      </button>
                      <button
                        type="button"
                        aria-pressed={isOnline}
                        onClick={() => updateRow(index, { present: true, learning_method: 'ออนไลน์' })}
                        className={cn(
                          'focus-ring cursor-pointer whitespace-nowrap rounded-lg px-2 py-1 font-medium transition-all',
                          isOnline ? 'bg-indigo-600 text-white shadow-xs dark:bg-indigo-500' : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        ออนไลน์
                      </button>
                      <button
                        type="button"
                        aria-pressed={isAbsent}
                        onClick={() => updateRow(index, { present: false, learning_method: null })}
                        className={cn(
                          'focus-ring cursor-pointer whitespace-nowrap rounded-lg px-2 py-1 font-medium transition-all',
                          isAbsent
                            ? 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/90 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800/70'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        ขาด
                      </button>
                    </div>
                  )}
                </div>

                {editing && (
                  <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
                    <label className="grid gap-1 text-xs">
                      รหัสนักศึกษา ลำดับ {index + 1}
                      <Input
                        data-workspace-field={`attendance.${index}.student_id`}
                        aria-invalid={rowIssues.some((issue) => issue.field === 'student_id')}
                        aria-describedby={rowIssues.length ? description : undefined}
                        maxLength={50}
                        value={row.student_id}
                        onFocus={() => setEditingRows((current) => new Set(current).add(index))}
                        onChange={(event) => updateRow(index, { student_id: event.target.value })}
                      />
                    </label>
                    <label className="grid gap-1 text-xs">
                      ชื่อผู้เรียน ลำดับ {index + 1}
                      <Input
                        data-workspace-field={`attendance.${index}.full_name`}
                        aria-invalid={rowIssues.some((issue) => issue.field === 'full_name')}
                        aria-describedby={rowIssues.length ? description : undefined}
                        maxLength={255}
                        value={row.full_name}
                        onFocus={() => setEditingRows((current) => new Set(current).add(index))}
                        onChange={(event) => updateRow(index, { full_name: event.target.value })}
                      />
                    </label>
                  </div>
                )}
                {rowIssues.length > 0 && (
                  <div id={description} className="grid gap-1 text-xs text-destructive sm:col-span-2">
                    <ul className="grid gap-1">
                      {rowIssues.map((issue) => (
                        <li key={issue.field}>{issue.message}</li>
                      ))}
                    </ul>
                    {rowIssues.some((issue) => issue.field === 'group_code') && (
                      <Button data-workspace-field={`attendance.${index}.group_code`} type="button" variant="outline" size="sm" className="w-fit" onClick={onReload}>
                        อัปเดตรายชื่อจากกลุ่มที่เลือก
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )
          })
        ) : (
          <div className="grid min-h-24 place-items-center text-sm text-muted-foreground">ไม่พบรายชื่อที่ค้นหา</div>
        )}
      </div>
    </div>
  )
}
