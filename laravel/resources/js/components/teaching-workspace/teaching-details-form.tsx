import { TeachingAssistantButton } from '@/components/teaching-assistant'
import { TeachingCalendarButton } from '@/components/teaching-calendar'
import { ArrowClockwise, BookOpen, CaretDown, CaretUp, Check, Database, MagnifyingGlass, NotePencil, UsersThree, WarningCircle, X } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AttendancePicker } from './attendance-picker'
import { ImageManager } from './image-manager'
import { FormField } from '@/components/form-field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { GroupOption, LevelCode, SubjectOption, TeachingDraftImage, TeachingLevelDraft, WorkspaceLoadState } from './types'
import { teachingLevels, selectedTeachingGroups } from './types'
import { searchSubjects, subjectsForLevel, withOrientationSubject } from './subject-options'

type Props = {
  errors: Record<string, string | undefined>
  levelCode: LevelCode
  value: TeachingLevelDraft
  groups: GroupOption[]
  subjects: SubjectOption[]
  subjectsLoading?: boolean
  subjectSource?: string
  subjectError?: string | null
  subjectTerm?: string | null
  subjectContext?: string
  loadState: WorkspaceLoadState
  images: TeachingDraftImage[]
  imageBusy: boolean
  sourceLabel: string
  scope: { year: string; semester: string; week: string | number }
  onChange: (value: TeachingLevelDraft) => void
  onSelectGroup: (groups: GroupOption[]) => Promise<void>
  onUploadImages: (files: File[]) => Promise<void>
  onDeleteImage: (image: TeachingDraftImage) => Promise<void>
  onReorderImages: (imageIds: string[]) => Promise<void>
  onRefreshSubjects?: () => void
}

export function TeachingDetailsForm({
  errors,
  levelCode,
  value,
  groups,
  subjects,
  subjectsLoading = false,
  subjectSource = 'unavailable',
  subjectError = null,
  subjectTerm = null,
  subjectContext = '',
  loadState,
  images,
  imageBusy,
  sourceLabel,
  scope,
  onChange,
  onSelectGroup,
  onUploadImages,
  onDeleteImage,
  onReorderImages,
  onRefreshSubjects,
}: Props) {
  const subjectId = `subject-${levelCode}`
  const groupErrorId = `group-error-${levelCode}`
  const attendanceErrorId = `attendance-error-${levelCode}`
  const term = `${scope.semester}/${scope.year}`
  const level = teachingLevels.find((item) => item.code === levelCode) ?? teachingLevels[0]
  const catalogueGroups = useMemo(() => {
    const options = groups.filter(group => group.group_code && (!group.level || group.level === levelCode))
    return new Map(options.map(group => [group.group_code, group]))
  }, [groups, levelCode])
  const savedGroups = selectedTeachingGroups(value)
  const levelGroups = [
    ...catalogueGroups.values(),
    ...savedGroups.filter(saved => !catalogueGroups.has(saved.group_code))
      .map(saved => ({ ...saved, level: levelCode, level_name: level.name, district_id: '', district_name: '' })),
  ]
  const selectableGroups = levelGroups.filter(group => group.group_code)
  const catalogueSubjects = useMemo(() => subjects.filter(subject => subject.source !== 'history'), [subjects])
  const levelSubjects = useMemo(() => subjectsForLevel(catalogueSubjects, levelCode, level.name), [catalogueSubjects, level.name, levelCode])
  const [showAllSubjects, setShowAllSubjects] = useState(false)
  const selectableSubjects = useMemo(() => {
    return withOrientationSubject(showAllSubjects ? catalogueSubjects : levelSubjects, levelCode)
  }, [showAllSubjects, levelSubjects, levelCode, catalogueSubjects])

  const groupIndex = levelGroups.findIndex((group) => group.group_code === value.class_group_code)
  const subjectIndex = selectableSubjects.findIndex((subject) => subject.subject === value.subject && subject.subject_code === value.subject_code)
  const [multipleGroups, setMultipleGroups] = useState(savedGroups.length > 1)
  const [pendingGroupCodes, setPendingGroupCodes] = useState(savedGroups.map(group => group.group_code).filter(Boolean))
  const savedGroupKey = JSON.stringify(savedGroups)
  useEffect(() => {
    setPendingGroupCodes(savedGroups.map(group => group.group_code).filter(Boolean))
    if (savedGroups.length > 1) setMultipleGroups(true)
  }, [savedGroupKey])
  const [manualSubject, setManualSubject] = useState(Boolean(value.subject && subjectIndex < 0))
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [openUpwards, setOpenUpwards] = useState(false)
  const comboboxRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const manualSubjectInputRef = useRef<HTMLInputElement>(null)
  const focusManualSubject = useRef(false)
  const [subjectQuery, setSubjectQuery] = useState('')
  const matchingSubjects = useMemo(() => searchSubjects(selectableSubjects, subjectQuery), [selectableSubjects, subjectQuery])
  const startManualSubject = (name = '') => {
    if (name) onChange({ ...value, subject: name.slice(0, 150), subject_code: '' })
    focusManualSubject.current = true
    setManualSubject(true)
    setDropdownOpen(false)
    setSubjectQuery('')
  }

  useEffect(() => {
    if (!manualSubject || !focusManualSubject.current) return
    focusManualSubject.current = false
    manualSubjectInputRef.current?.focus()
  }, [manualSubject])

  useEffect(() => {
    setSubjectQuery('')
    setDropdownOpen(false)
  }, [levelCode, term, subjectContext, value.class_group_code])

  // Detect whether to open upwards or downwards based on available viewport space
  useEffect(() => {
    if (!dropdownOpen || !comboboxRef.current) return
    const rect = comboboxRef.current.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top
    setOpenUpwards(spaceBelow < 280 && spaceAbove > 240)

    const timer = setTimeout(() => {
      searchInputRef.current?.focus()
    }, 40)
    return () => clearTimeout(timer)
  }, [dropdownOpen])

  // Close dropdown on click outside or escape key
  useEffect(() => {
    if (!dropdownOpen) return
    const handleClickOutside = (event: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(event.target as Node)) {
        setDropdownOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDropdownOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [dropdownOpen])
  const selectedGroups = savedGroups.flatMap(saved => {
    const group = selectableGroups.find(option => option.group_code === saved.group_code)
    return group ? [group] : []
  })
  const pendingGroups = selectableGroups.filter(group => pendingGroupCodes.includes(group.group_code))

  return <div className="grid gap-7">
    <section className="grid gap-4" aria-labelledby={`teaching-basics-${levelCode}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconBadge tone="blue" size="md"><BookOpen size={20} weight="duotone" /></IconBadge>
          <div>
            <h2 id={`teaching-basics-${levelCode}`} className="text-lg font-semibold tracking-[-.02em] text-foreground">{level.name}</h2>
            <p className="text-xs text-muted-foreground">เลือกกลุ่มเรียนและรายวิชาสำหรับบันทึกนี้</p>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <TeachingCalendarButton level={levelCode} year={scope.year} semester={scope.semester} week={scope.week} />
            <TeachingAssistantButton workspace={{
              scope, level: levelCode, subject: value.subject,
              append: (field, text) => {
                const combined = [value[field], text].filter(Boolean).join('\n')
                if (combined.length > 10000) return false
                onChange({ ...value, [field]: combined })
                return true
              },
            }} />
          </div>
          <Badge variant="outline" className="gap-1.5 px-3 py-1"><Database size={14} weight="duotone" className="text-primary" />{sourceLabel}{value.attendance.length > 0 && value.attendance_term ? ` · ${value.attendance_term}` : ''}</Badge>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby={`teaching-group-${levelCode}`} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border/80 bg-muted/20 p-4">
          <div className="flex min-h-9 items-center justify-between gap-2">
            <h3 id={`teaching-group-${levelCode}`} className="text-sm font-semibold">กลุ่มเรียน</h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loadState.loading || (!multipleGroups && selectableGroups.length < 2)}
              onClick={() => {
                setPendingGroupCodes(savedGroups.map(group => group.group_code).filter(Boolean))
                setMultipleGroups(current => !current)
              }}
            >
              {multipleGroups ? 'เลือกกลุ่มเดียว' : 'เลือกหลายกลุ่ม'}
            </Button>
          </div>
          {multipleGroups ? (
            <div className="grid gap-3" data-workspace-field="group">
              <fieldset aria-invalid={!!errors.group} aria-describedby={errors.group ? groupErrorId : undefined} className="max-h-60 overflow-y-auto rounded-lg border bg-card p-2" disabled={loadState.loading}>
                <legend className="px-1 text-xs font-medium">เลือกกลุ่มเรียนที่จะรวมในบันทึกเดียว</legend>
                {selectableGroups.map(group => <label key={group.group_code} className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2.5 text-sm hover:bg-muted/40"><input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={pendingGroupCodes.includes(group.group_code)} onChange={event => setPendingGroupCodes(current => event.target.checked ? [...current, group.group_code] : current.filter(code => code !== group.group_code))} /><span className="min-w-0 break-words">{group.class_name || group.group_code} {group.class_name && <small className="text-muted-foreground">({group.group_code})</small>}</span></label>)}
              </fieldset>
              {errors.group && <p id={groupErrorId} className="text-xs text-destructive">{errors.group} กรุณากดใช้กลุ่มที่เลือกเพื่อยืนยัน</p>}
              <Button type="button" variant="outline" className="h-auto min-h-10 whitespace-normal py-2 text-center" disabled={loadState.loading || !pendingGroups.length} onClick={() => void onSelectGroup(pendingGroups)}>ใช้กลุ่มที่เลือกและรวมรายชื่อ ({pendingGroups.length})</Button>
            </div>
          ) : (
            <FormField error={errors.group} label="เลือกกลุ่มเรียน">
              <NativeSelect
                data-workspace-field="group"
                className="truncate"
                disabled={loadState.loading || !levelGroups.length}
                value={savedGroups.length === 1 && groupIndex >= 0 ? String(groupIndex) : ''}
                onChange={(event) => {
                  if (!event.target.value) return
                  const group = levelGroups[Number(event.target.value)]
                  if (group?.group_code) void onSelectGroup([group])
                }}
              >
                <option value="" disabled>{levelGroups.length ? 'เลือกกลุ่มเรียน' : 'ไม่พบกลุ่มเรียนในระดับนี้'}</option>
                {levelGroups.map((group, index) => <option key={`${group.group_code}|${group.class_name}`} value={index}>{group.class_name && group.group_code ? `${group.class_name} (${group.group_code})` : group.class_name || group.group_code}</option>)}
              </NativeSelect>
            </FormField>
          )}
          {savedGroups.length > 1 && <div className="flex flex-wrap gap-2" aria-label="กลุ่มที่ใช้ในบันทึก">{savedGroups.map(group => <Badge key={group.group_code} variant="secondary">{group.class_name || group.group_code}</Badge>)}</div>}
          <div className="mt-auto flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={loadState.loading || !selectedGroups.length} onClick={() => void onSelectGroup(selectedGroups)}>
              <UsersThree size={14} />
              {loadState.loading ? 'กำลังโหลดรายชื่อ...' : savedGroups.length > 1 ? `อัปเดตรายชื่อจาก ${savedGroups.length} กลุ่ม` : value.attendance.length ? 'อัปเดตรายชื่อจากกลุ่มนี้' : 'อัปเดตรายชื่อ'}
            </Button>
          </div>
        </section>

        <section aria-labelledby={`teaching-subject-${levelCode}`} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border/80 bg-muted/20 p-4">
          <div className="flex min-h-9 items-center justify-between gap-2">
            <h3 id={`teaching-subject-${levelCode}`} className="text-sm font-semibold">รายวิชา</h3>
            <Button type="button" variant="outline" size="sm" onClick={() => manualSubject ? setManualSubject(false) : startManualSubject()}>
              {manualSubject ? 'เลือกจากระบบ' : 'กรอกรายวิชาเอง'}
            </Button>
          </div>
          {manualSubject || (!subjectsLoading && !selectableSubjects.length) ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField error={errors.subject} label="ชื่อรายวิชา *">
                <Input ref={manualSubjectInputRef} data-workspace-field="subject" maxLength={150} value={value.subject} onChange={(event) => onChange({ ...value, subject: event.target.value })} placeholder="ระบุชื่อวิชา" />
              </FormField>
              <FormField label="รหัสวิชา">
                <Input maxLength={50} value={value.subject_code} onChange={(event) => onChange({ ...value, subject_code: event.target.value })} placeholder="เช่น ทช11002" />
              </FormField>
            </div>
          ) : (
            <FormField htmlFor={subjectId} error={errors.subject} label="เลือกรายวิชา *">
              <div ref={comboboxRef} className="relative">
                <button
                  ref={triggerRef}
                  id={subjectId}
                  aria-invalid={!!errors.subject}
                  aria-describedby={errors.subject ? `${subjectId}-description` : undefined}
                  type="button"
                  data-workspace-field="subject"
                  disabled={!selectableSubjects.length}
                  onClick={() => setDropdownOpen((open) => !open)}
                  aria-label="เลือกรายวิชา"
                  aria-expanded={dropdownOpen}
                  aria-haspopup="listbox"
                  className={cn(
                    'flex h-9 w-full cursor-pointer items-center justify-between rounded-xl border border-input bg-card px-3 text-left text-[13px] text-foreground transition-[border-color,box-shadow] duration-150',
                    'hover:border-primary/45 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20',
                    (!selectableSubjects.length) && 'cursor-not-allowed opacity-50 bg-muted'
                  )}
                >
                  <span className={cn('truncate', !value.subject && 'text-muted-foreground')}>
                    {subjectsLoading
                      ? 'กำลังโหลดรายวิชา...'
                      : value.subject
                        ? `${value.subject_code ? `${value.subject_code} - ` : ''}${value.subject}`
                        : 'เลือกรายวิชา'}
                  </span>
                  <span className="pointer-events-none ml-2 flex shrink-0 items-center text-muted-foreground">
                    {dropdownOpen ? <CaretUp size={15} /> : <CaretDown size={15} />}
                  </span>
                </button>

                {/* Hidden select to preserve form inspections, accessibility, and focus */}
                <select
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only pointer-events-none"
                  value={subjectIndex >= 0 ? String(subjectIndex) : ''}
                  onChange={(event) => {
                    if (!event.target.value) return
                    const subject = selectableSubjects[Number(event.target.value)]
                    if (subject) onChange({ ...value, subject: subject.subject, subject_code: subject.subject_code })
                  }}
                >
                  <option value="">เลือกรายวิชา</option>
                  {selectableSubjects.map((subject, index) => (
                    <option key={`${subject.level}|${subject.subject_code}|${subject.subject}`} value={index}>
                      {subject.subject_code ? `${subject.subject_code} - ` : ''}{subject.subject}
                    </option>
                  ))}
                </select>

                {dropdownOpen && (
                  <div
                    role="listbox" aria-label="รายวิชาหรือกิจกรรม"
                    className={cn(
                      'absolute left-0 z-50 w-full rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl',
                      openUpwards ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                    )}
                  >
                    <div className="border-b border-border/60 p-2 bg-muted/20">
                      <div className="relative">
                        <MagnifyingGlass
                          size={15}
                          className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                        />
                        <Input
                          ref={searchInputRef}
                          type="search"
                          value={subjectQuery}
                          onChange={(event) => setSubjectQuery(event.target.value)}
                          aria-label="ค้นหาหรือกรอกชื่อรายวิชา"
                          placeholder="ค้นหารายวิชา หรือพิมพ์ชื่อวิชาเอง..."
                          onKeyDown={(event) => {
                            if (event.key !== 'Enter' || !subjectQuery.trim() || event.nativeEvent.isComposing) return
                            event.preventDefault()
                            const query = subjectQuery.trim().toLocaleLowerCase('th')
                            const exact = matchingSubjects.find(subject => subject.subject.toLocaleLowerCase('th') === query || subject.subject_code.toLocaleLowerCase('th') === query)
                            if (exact) {
                              onChange({ ...value, subject: exact.subject, subject_code: exact.subject_code })
                              setDropdownOpen(false)
                              setSubjectQuery('')
                              triggerRef.current?.focus()
                            } else startManualSubject(subjectQuery.trim())
                          }}
                          className="h-8 pl-8 pr-7 text-xs bg-background"
                        />
                        {subjectQuery && (
                          <button
                            type="button"
                            onClick={() => setSubjectQuery('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto p-1 text-xs overscroll-contain">
                      {!matchingSubjects.length ? (
                        <div className="py-6 text-center text-xs text-muted-foreground">
                          ไม่พบรายวิชาที่ค้นหา &ldquo;{subjectQuery}&rdquo;
                        </div>
                      ) : (
                        (['activity', 'sdl'] as const).map((source) => {
                          const items = matchingSubjects.filter((subject) => (subject.source || 'sdl') === source)
                          if (!items.length) return null
                          return (
                            <div key={source} className="mb-2 last:mb-0">
                              <div className="px-2 py-1 text-[11px] font-semibold text-muted-foreground">
                                {source === 'activity' ? 'กิจกรรม' : 'SDL School'} ({items.length})
                              </div>
                              <div className="space-y-0.5">
                                {items.map((subject) => {
                                  const isSelected = subject.subject === value.subject && subject.subject_code === value.subject_code
                                  return (
                                    <button
                                      key={`${subject.level}|${subject.subject_code}|${subject.subject}`}
                                      type="button"
                                      role="option" aria-selected={isSelected} aria-label={[subject.subject_code, subject.subject].filter(Boolean).join(' - ')}
                                      onClick={() => {
                                        onChange({ ...value, subject: subject.subject, subject_code: subject.subject_code })
                                        setDropdownOpen(false)
                                        setSubjectQuery('')
                                        triggerRef.current?.focus()
                                      }}
                                      className={cn(
                                        'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors',
                                        isSelected
                                          ? 'bg-primary/10 text-primary font-semibold'
                                          : 'hover:bg-muted/70 text-foreground'
                                      )}
                                    >
                                      <div className="min-w-0 flex-1 truncate">
                                        {subject.subject_code && (
                                          <span className="font-semibold text-foreground/90 mr-1.5">
                                            {subject.subject_code}
                                          </span>
                                        )}
                                        <span>{subject.subject}</span>
                                        {(showAllSubjects || levelSubjects.length === 0) && subject.level ? (
                                          <span className="ml-1.5 text-[11px] text-muted-foreground">
                                            ({subject.level})
                                          </span>
                                        ) : null}
                                      </div>
                                      {isSelected && (
                                        <Check size={14} className="shrink-0 text-primary" weight="bold" />
                                      )}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })
                      )}
                    </div>
                    <div className="border-t border-border/60 p-2">
                      <Button type="button" variant="ghost" size="sm" className="h-auto w-full justify-start whitespace-normal text-left" onClick={() => startManualSubject(subjectQuery.trim())}>
                        <NotePencil size={16} className="shrink-0" />
                        {subjectQuery.trim() ? `ใช้ชื่อ “${subjectQuery.trim()}” เป็นรายวิชา` : 'กรอกรายวิชาเอง'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </FormField>
          )}
          <div className="mt-auto flex flex-wrap items-center gap-2">
            {onRefreshSubjects && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={subjectsLoading}
                onClick={() => void onRefreshSubjects()}
                title="ดึงข้อมูลรายวิชาล่าสุดจากระบบ SDL School"
                className="gap-1.5 text-xs"
              >
                <ArrowClockwise size={13} className={subjectsLoading ? 'animate-spin' : ''} />
                {subjectsLoading ? 'กำลังอัปเดต...' : 'อัปเดตรายวิชา'}
              </Button>
            )}
            {levelSubjects.length > 0 && catalogueSubjects.length > levelSubjects.length && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAllSubjects((current) => !current)}
                className="text-xs text-muted-foreground"
              >
                {showAllSubjects ? `เฉพาะ${level.name}` : `วิชาทั้งหมด (${catalogueSubjects.length})`}
              </Button>
            )}
            {levelSubjects.length === 0 && selectableSubjects.length > 0 && !manualSubject && (
              <span className="text-xs text-muted-foreground">แสดงวิชาทั้งหมด {selectableSubjects.length} วิชา</span>
            )}
          </div>
        </section>
        {subjectError && (
          <div role="status" className="col-span-full flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-800 dark:text-amber-200">
            <WarningCircle size={15} className="shrink-0" />
            <span>{subjectError}</span>
          </div>
        )}
      </div>
    </section>

    <section className="grid gap-4 border-t border-border/75 pt-6" aria-labelledby={`teaching-content-${levelCode}`}>
      <div className="flex items-center gap-3">
        <IconBadge tone="blue" size="md"><NotePencil size={20} weight="duotone" /></IconBadge>
        <div>
          <h3 id={`teaching-content-${levelCode}`} className="font-semibold text-foreground">เนื้อหาหลังการสอน</h3>
          <p className="text-xs text-muted-foreground">ส่วนสำคัญของบันทึกจะแสดงตลอดและบันทึกอัตโนมัติ</p>
        </div>
      </div>
      <FormField error={errors.result} label="ผลการจัดการเรียนรู้ *" hint={`${value.result.length.toLocaleString('th-TH')} / 10,000 ตัวอักษร`}><Textarea data-workspace-field="result" rows={6} maxLength={10000} value={value.result} onChange={(event) => onChange({ ...value, result: event.target.value })} placeholder="สรุปผลการเรียนรู้ สิ่งที่ผู้เรียนทำได้ และหลักฐานที่สังเกตพบ" /></FormField>
      <div className="grid gap-4 md:grid-cols-2"><FormField label="ปัญหาและอุปสรรค" hint={`${value.problem.length.toLocaleString('th-TH')} ตัวอักษร`}><Textarea rows={5} value={value.problem} onChange={(event) => onChange({ ...value, problem: event.target.value })} placeholder="บันทึกปัญหาที่เกิดขึ้นจริง" /></FormField><FormField label="ข้อเสนอแนะและแนวทางแก้ไข" hint={`${value.suggestion.length.toLocaleString('th-TH')} ตัวอักษร`}><Textarea rows={5} value={value.suggestion} onChange={(event) => onChange({ ...value, suggestion: event.target.value })} placeholder="แนวทางสำหรับสัปดาห์ถัดไป" /></FormField></div>
    </section>

    <section className="grid gap-4 border-t border-border/75 pt-6" aria-labelledby={`teaching-attendance-${levelCode}`}>
      <div className="flex items-center gap-3">
        <IconBadge tone="teal" size="md"><UsersThree size={20} weight="duotone" /></IconBadge>
        <div>
          <h3 id={`teaching-attendance-${levelCode}`} className="font-semibold text-foreground">ตรวจรายชื่อและวิธีเรียน</h3>
          <p className="text-xs text-muted-foreground">เลือกผู้มาเรียนและวิธีเรียนตามข้อมูลจริง ระบบเก็บร่างอัตโนมัติ</p>
        </div>
      </div>
      {value.attendance_mode === 'roster' && value.attendance.length > 0 && value.attendance_term !== term && <div role="status" className="grid gap-3 rounded-2xl border border-amber-300/70 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"><p><b>เปลี่ยนภาคเรียนแล้ว กรุณาตรวจรายชื่อใหม่</b><br />รายชื่อนี้มาจากภาคเรียน {value.attendance_term || 'ที่ยังไม่ระบุ'} แต่บันทึกกำลังใช้ภาคเรียน {term} สถานะเช็กชื่อเดิมยังคงอยู่ กรุณาอัปเดตรายชื่อและตรวจผู้มาเรียนตามจริง</p><Button type="button" variant="outline" size="sm" className="justify-self-start" disabled={loadState.loading || !value.class_group_code} onClick={() => void onSelectGroup(selectedGroups)}>{loadState.loading ? 'กำลังโหลดรายชื่อ...' : 'อัปเดตรายชื่อภาคเรียนนี้'}</Button></div>}
      {value.attendance_mode === 'roster' && errors.attendance && <p className="text-xs font-medium text-destructive" id={attendanceErrorId}>{errors.attendance}</p>}
      <div className="inline-flex w-fit flex-wrap gap-1 rounded-xl border border-border/80 bg-muted/40 p-1" role="group" aria-label="รูปแบบข้อมูลผู้เรียน"><Button
        data-workspace-field={value.attendance_mode === 'roster' ? 'attendance' : undefined}
        aria-describedby={value.attendance_mode === 'roster' && errors.attendance ? attendanceErrorId : undefined}
        aria-invalid={value.attendance_mode === 'roster' && !!errors.attendance} type="button" size="sm" variant={value.attendance_mode === 'roster' ? 'default' : 'ghost'} className="h-8 rounded-lg" aria-pressed={value.attendance_mode === 'roster'} onClick={() => onChange({ ...value, attendance_mode: 'roster', total: value.attendance.length, present: value.attendance.filter((row) => row.present).length, attendance_reviewed: false })}>เช็กรายชื่อรายคน</Button><Button type="button" size="sm" variant={value.attendance_mode === 'counts' ? 'default' : 'ghost'} className="h-8 rounded-lg" aria-pressed={value.attendance_mode === 'counts'} onClick={() => onChange({ ...value, attendance_mode: 'counts', attendance_reviewed: false })}>ระบุยอดรวมแทนรายชื่อ</Button></div>
      {value.attendance_mode === 'counts' ? <div className="grid gap-4 rounded-2xl border border-border/80 bg-muted/20 p-4">
        <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"><WarningCircle size={17} className="mt-0.5 shrink-0" />ระบุยอดรวมผู้เรียนและจำนวนมาเรียนตามข้อมูลจริง</div>
        <div className="grid gap-4 sm:grid-cols-2"><FormField error={errors.attendance} label="ผู้เรียนทั้งหมด"><Input data-workspace-field="attendance" type="number" min={0} max={10000} value={value.total} onChange={(event) => { const total = Math.max(0, Number(event.target.value)); onChange({ ...value, total, present: Math.min(value.present, total), attendance_reviewed: false }) }} /></FormField><FormField label="มาเรียน"><Input type="number" min={0} max={value.total} value={value.present} onChange={(event) => onChange({ ...value, present: Math.max(0, Math.min(Number(event.target.value), value.total)), attendance_reviewed: false })} /></FormField></div>
      </div> : <AttendancePicker rows={value.attendance} levelCode={levelCode} groupCode={savedGroups.map(group => group.group_code)} state={loadState} onReload={() => void onSelectGroup(selectedGroups)} onChange={(attendance) => onChange({ ...value, attendance, attendance_mode: 'roster', total: attendance.length, present: attendance.filter((row) => row.present).length })} />}
    </section>

    <section className="border-t pt-6">
      <ImageManager images={images} busy={imageBusy} onUpload={onUploadImages} onDelete={onDeleteImage} onReorder={onReorderImages} />
    </section>
  </div>
}
