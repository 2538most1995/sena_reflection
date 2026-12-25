import * as Dialog from '@radix-ui/react-dialog'
import { CalendarDots, CaretDown, CaretUp, Copy, Key, Lightbulb, PaperPlaneTilt, Plus, Sparkle, X } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { loadTeachingCalendar } from '@/components/teaching-calendar'
import { teachingLevels, type LevelCode } from '@/components/teaching-workspace/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { appFetch } from '@/lib/app-url'
import {
  countPromptExamples,
  filterPromptExamples,
  formatPromptExample,
  mergePromptText,
  promptCategories,
  teachingAssistantTasks as tasks,
  type PromptCategory,
  type PromptExample,
  type TeachingAssistantField as Field,
  type TeachingAssistantTask as Task,
} from '@/lib/teaching-assistant-prompts'
import { cn, thaiDate } from '@/lib/utils'

const maxTurns = 6
const maxPromptLength = 10000
const followUps = ['ขออีก 3 แบบ', 'ปรับเป็นภาษาทางการ', 'ย่อให้กระชับ', 'ขยายความพร้อมตัวอย่าง', 'ปรับถ้อยคำให้สุภาพและเป็นกลาง']
const placeholders: Record<Task, string> = {
  ask: 'เช่น ช่วยร่างบันทึกหลังสอนครบ 3 หัวข้อ หรือออกแบบกิจกรรมสอนเรื่องเซต',
  result: 'เช่น ผู้เรียนแยกประเภทของเซตได้ และทำใบงานเสร็จครบตามกำหนด',
  problem: 'เช่น ผู้เรียนบางส่วนมาพบกลุ่มไม่สม่ำเสมอ และยังสับสนเรื่องเซตว่าง',
  suggestion: 'เช่น สัปดาห์หน้าจะทบทวนเรื่องเซตว่างด้วยตัวอย่างใกล้ตัวและส่งใบงานเสริมผ่านไลน์',
}
const taskBadgeTone: Record<Task, string> = {
  result: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
  problem: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
  suggestion: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  ask: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
}
type Turn = { task: Task; prompt: string; answer: string }
type Workspace = {
  level: LevelCode
  scope: { year: string; semester: string; week: string | number }
  subject: string
  append: (field: Field, text: string) => boolean
}

async function send(path: string, body: object, signal: AbortSignal) {
  const response = await appFetch(path, {
    method: 'POST',
    headers: {
      Accept: 'application/json', 'Content-Type': 'application/json',
      'X-CSRF-TOKEN': document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content || '',
    },
    body: JSON.stringify(body),
    signal,
  })
  if (response.status === 429) throw new Error('ส่งคำขอถี่เกินไปหรือโควตาเต็ม กรุณารอสักครู่แล้วลองใหม่')
  if ([401, 419].includes(response.status)) throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่')
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw new Error(response.status === 500 ? 'ระบบขัดข้อง กรุณาลองอีกครั้ง' : data?.message || 'ติดต่อผู้ช่วย AI ไม่สำเร็จ')
  return data
}

export function TeachingAssistantButton({ workspace, admin = false }: { workspace?: Workspace; admin?: boolean }) {
  const [open, setOpen] = useState(false)
  const [savingKey, setSavingKey] = useState(false)
  const [pending, setPending] = useState<Pick<Turn, 'task' | 'prompt'> | null>(null)
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  function changeOpen(next: boolean) {
    if (!next && savingKey) return
    if (!next) {
      if (current.current) current.current.abort()
      else setPending(null)
    }
    setOpen(next)
  }
  return <Dialog.Root open={open} onOpenChange={changeOpen}>
    <Dialog.Trigger asChild>
      <Button type="button" size="lg" className="gap-2 bg-violet-600 px-4 text-sm text-white hover:bg-violet-700">
        <Sparkle weight="fill" size={19} />ผู้ช่วย AI
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm" />
      <Dialog.Content className="fixed inset-x-2 top-1/2 z-50 mx-auto flex max-h-[92dvh] max-w-2xl -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-card text-foreground shadow-xl" onInteractOutside={e => e.preventDefault()}>
        <div className="flex items-center gap-3 border-b p-4 sm:px-6">
          <span className="rounded-xl bg-violet-500/10 p-2.5 text-violet-600 dark:text-violet-300"><Sparkle size={23} weight="duotone" /></span>
          <div className="flex-1">
            <Dialog.Title className="text-lg font-semibold">ผู้ช่วย AI</Dialog.Title>
            <Dialog.Description className="text-xs text-muted-foreground">Google Gemini · ตรวจสอบคำตอบก่อนนำไปใช้</Dialog.Description>
          </div>
          <Dialog.Close asChild><Button type="button" disabled={savingKey} variant="ghost" size="icon" aria-label="ปิดผู้ช่วย AI"><X size={20} /></Button></Dialog.Close>
        </div>
        <AssistantPanel workspace={workspace} admin={admin} current={current} pending={pending} setPending={setPending} setSavingKey={setSavingKey} close={() => changeOpen(false)} />
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
}

function AssistantPanel({ workspace, admin, current, pending, setPending, setSavingKey, close }: {
  workspace?: Workspace
  admin: boolean
  current: { current: AbortController | null }
  pending: Pick<Turn, 'task' | 'prompt'> | null
  setPending: (value: Pick<Turn, 'task' | 'prompt'> | null) => void
  setSavingKey: (value: boolean) => void
  close: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [task, setTask] = useState<Task>(pending?.task ?? 'ask')
  const [prompt, setPrompt] = useState(pending?.prompt ?? '')
  const [appliedPrompt, setAppliedPrompt] = useState('')
  const [showPrompts, setShowPrompts] = useState(() => !pending && window.matchMedia('(min-width: 640px) and (min-height: 800px)').matches)
  const [promptCategory, setPromptCategory] = useState<PromptCategory>('all')
  const [turns, setTurns] = useState<Turn[]>([])
  const latest = turns[turns.length - 1]
  const answer = latest?.answer ?? ''
  const destination = latest?.task !== 'ask' ? latest?.task : undefined
  const questionBox = useRef<HTMLTextAreaElement>(null)
  const [error, setError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [settings, setSettings] = useState(admin && !pending)
  const [model, setModel] = useState('gemini-flash-lite-latest')
  const keyInput = useRef<HTMLInputElement>(null)
  const responseBox = useRef<HTMLDivElement>(null)
  const week = Number(workspace?.scope.week) || undefined
  const level = teachingLevels.find(l => l.code === workspace?.level)
  const context = workspace ? [level?.name, week && `สัปดาห์ที่ ${week}`, workspace.subject].filter(Boolean).join(' · ') : ''
  const visibleExamples = filterPromptExamples(promptCategory)
  const hasCustomPrompt = prompt.trim().length > 0 && prompt.trim() !== appliedPrompt.trim()

  function clearNotices() {
    setError('')
    setFeedback('')
  }

  function applyExample(example: PromptExample, mode: 'replace' | 'combine') {
    const formatted = formatPromptExample(example, workspace?.subject)
    const merged = mergePromptText(prompt, formatted, mode, maxPromptLength)
    clearNotices()
    if (!merged.ok) {
      setError(merged.error)
      return
    }
    setTask(example.task)
    setPrompt(merged.text)
    setAppliedPrompt(mode === 'replace' ? merged.text : '')
    setShowPrompts(false)
    setFeedback(`ใส่ตัวอย่าง “${example.title}” แล้ว แก้ข้อความใน [ ] ให้ตรงกับการสอนจริงก่อนส่ง`)
    requestAnimationFrame(() => questionBox.current?.focus())
  }

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (busy || (current.current && !current.current.signal.aborted)) return
    const request = new AbortController()
    current.current = request
    const timer = window.setTimeout(() => request.abort(new DOMException('Timeout', 'TimeoutError')), 45000)
    clearNotices()
    setBusy(true)
    if (settings) setSavingKey(true)
    else setPending({ task, prompt })
    try {
      await action(request.signal)
    } catch (e) {
      if (request.signal.reason?.name === 'TimeoutError') setError('รอคำตอบนานเกินไป กรุณาลองอีกครั้ง')
      else if (!request.signal.aborted) setError(e instanceof Error && !(e instanceof TypeError || e instanceof DOMException) ? e.message : 'เชื่อมต่อไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      window.clearTimeout(timer)
      if (current.current === request) {
        current.current = null
        if (!request.signal.aborted || request.signal.reason?.name === 'TimeoutError') setPending(null)
        setBusy(false)
        setSavingKey(false)
      }
    }
  }

  async function addTopics(signal: AbortSignal) {
    if (!workspace || !week) return
    const { year, semester } = workspace.scope
    const calendar = await loadTeachingCalendar({ year, semester, level: workspace.level }, signal)
    signal.throwIfAborted()
    const rows = calendar.entries.filter(row => row.week === week)
    if (!rows.length) throw new Error('ยังไม่มีหัวข้อในปฏิทินของสัปดาห์นี้ พิมพ์หัวข้อเองได้เลย')
    const text = [prompt.trim(), ...rows.map(row => `${thaiDate(row.date)} · ${row.subject} — ${row.topic}`)].filter(Boolean).join('\n')
    if (text.length > maxPromptLength) throw new Error('ข้อความรวมยาวเกิน 10,000 ตัวอักษร กรุณาเลือกพิมพ์เฉพาะหัวข้อที่ต้องการ')
    setPrompt(text)
    setAppliedPrompt('')
  }

  async function submit(signal: AbortSignal) {
    if (settings) {
      const key = keyInput.current?.value.trim()
      if (!key) throw new Error('กรุณากรอก API Key')
      const data = await send('/admin/teaching-assistant', { key, model }, signal)
      signal.throwIfAborted()
      if (keyInput.current) keyInput.current.value = ''
      setSettings(false)
      setFeedback(data.message + (data.model === 'gemini-flash-lite-latest' ? ' · Flash-Lite' : ' · Flash'))
      return
    }
    if (!prompt.trim()) throw new Error('กรุณาพิมพ์คำถามหรือบันทึกสั้น ๆ')
    const previous = turns.filter(turn => turn.answer.trim())
    const history = previous.map(({ prompt, answer }) => ({ prompt, answer }))
    const data = await send('/teaching-assistant', {
      task, prompt: prompt.trim(), history, level: workspace?.level, week, subject: workspace?.subject || undefined,
    }, signal)
    signal.throwIfAborted()
    if (typeof data.answer !== 'string' || !data.answer.trim()) {
      throw new Error('ผู้ช่วย AI ไม่ได้ส่งข้อความคำตอบกลับมา กรุณาลองส่งคำถามเดิมอีกครั้ง')
    }
    const next = { task, prompt: prompt.trim(), answer: data.answer }
    setTurns([...previous, next].slice(-maxTurns))
    setPrompt('')
    setAppliedPrompt('')
    setShowPrompts(false)
    requestAnimationFrame(() => responseBox.current?.scrollIntoView({ block: 'start' }))
  }

  return <div className="grid grid-cols-1 gap-4 overflow-y-auto overscroll-contain p-4 sm:p-6">
    {admin && <Button type="button" variant="outline" disabled={busy} className="justify-self-start" onClick={() => { clearNotices(); setSettings(!settings) }}>
      {settings ? <><Sparkle size={16} />ถามผู้ช่วย AI</> : <><Key size={16} />ตั้งค่าคีย์ Gemini</>}
    </Button>}
    {settings ? <>
      <label className="grid gap-2 text-sm font-semibold">โมเดลที่ต้องการทดสอบและใช้ทั้งอำเภอ
        <NativeSelect disabled={busy} value={model} onChange={event => { setModel(event.target.value); setError('') }}>
          <option value="gemini-flash-lite-latest">Gemini Flash-Lite (แนะนำ)</option>
          <option value="gemini-flash-latest">Gemini Flash</option>
        </NativeSelect>
      </label>
      <label className="grid gap-2 text-sm font-semibold">Gemini API Key สำหรับทั้งอำเภอ
        <Input ref={keyInput} type="password" disabled={busy} autoComplete="new-password" maxLength={256} placeholder="วางคีย์ใหม่ที่นี่" />
      </label>
      <p className="text-xs leading-relaxed text-muted-foreground">ระบบจะทดสอบให้โมเดลที่เลือกตอบข้อความสั้น ๆ เมื่อได้รับคำตอบแล้วจึงบันทึกโมเดลและคีย์แบบเข้ารหัส หากทดสอบไม่ผ่านจะคงค่าเดิมไว้</p>
    </> : <>
      {workspace && context && <p className="rounded-lg bg-muted px-3 py-2 text-sm [overflow-wrap:anywhere]">{context}</p>}
      <label className="grid gap-2 text-sm font-semibold">ให้ AI ช่วยเรื่องใด
        <NativeSelect value={task} disabled={busy} onChange={e => {
          const nextTask = e.target.value as Task
          clearNotices()
          setTask(nextTask)
          setPromptCategory(nextTask)
        }}>
          {Object.entries(tasks).map(([value, label]) => <option key={value} value={value}>{value === 'ask' ? label : 'ร่าง' + label}</option>)}
        </NativeSelect>
      </label>
      {latest && <>
        <div ref={responseBox} className="flex scroll-mt-3 flex-wrap items-start justify-between gap-2">
          {turns.length > 1 ? <details className="min-w-0 flex-1 text-sm">
            <summary className="cursor-pointer text-muted-foreground">บทสนทนาก่อนหน้า ({turns.length - 1})</summary>
            <div className="mt-2 grid max-h-56 gap-3 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">
              {turns.slice(0, -1).map((turn, index) => <div key={index} className="border-l-2 pl-3">
                <p className="font-semibold">{turn.prompt}</p>
                <p>{turn.answer}</p>
              </div>)}
            </div>
          </details> : <span className="text-xs text-muted-foreground">ถามต่อจากคำตอบนี้ได้เลย</span>}
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => {
            setTurns([])
            setPrompt('')
            setAppliedPrompt('')
            clearNotices()
            questionBox.current?.focus()
          }}>เริ่มสนทนาใหม่</Button>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-violet-400/40 bg-violet-500/5 p-3">
          <p className="max-h-24 overflow-y-auto whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{latest.prompt}</p>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <label htmlFor="ai-answer" className="text-sm font-semibold">คำตอบที่แก้ไขได้</label>
            {destination && <span className="text-xs text-muted-foreground">{tasks[destination]}</span>}
          </div>
          <Textarea id="ai-answer" className="bg-card font-normal" rows={6} maxLength={32000} readOnly={busy} value={answer} onChange={e => {
            setTurns([...turns.slice(0, -1), { ...latest, answer: e.target.value }])
            clearNotices()
          }} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!answer.trim()} onClick={async () => {
              try { await navigator.clipboard.writeText(answer); setFeedback('คัดลอกแล้ว') }
              catch { setError('กรุณาเลือกข้อความและคัดลอกด้วยตนเอง') }
            }}><Copy size={16} />คัดลอก</Button>
            {workspace && destination && <Button type="button" disabled={busy || !answer.trim()} onClick={() => {
              if (workspace.append(destination, answer.trim())) close()
              else setError('ข้อความรวมเกิน 10,000 ตัวอักษร กรุณาย่อคำตอบก่อนนำไปใช้')
            }}><Plus size={16} />เพิ่มต่อท้ายในบันทึก</Button>}
          </div>
        </div>
        {!prompt && answer.trim() && <div className="flex flex-wrap gap-2">
          {followUps.map(text => <Button key={text} type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
            setPrompt(text)
            setAppliedPrompt('')
            clearNotices()
            questionBox.current?.focus()
          }}>{text}</Button>)}
        </div>}
      </>}
      <section aria-label="ตัวช่วย Prompt ตัวอย่าง" className="grid min-w-0 gap-2.5 rounded-xl border border-violet-400/35 bg-muted/30 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-300">
              <Lightbulb size={16} weight="duotone" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">ตัวช่วย Prompt ตัวอย่าง (บันทึกหลังสอน)</p>
              <p className="text-[11px] leading-snug text-muted-foreground">ดูแนวทางหรือกดนำไปใช้ แล้วแก้ข้อความใน [ ] ให้ตรงกับการสอนจริง</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={busy}
            aria-expanded={showPrompts}
            aria-controls="ai-prompt-helper"
            onClick={() => { clearNotices(); setShowPrompts(open => !open) }}
          >
            {showPrompts ? <><CaretUp size={13} />ซ่อนตัวอย่าง</> : <><CaretDown size={13} />ดูตัวอย่าง ({countPromptExamples('all')})</>}
          </Button>
        </div>
        {showPrompts && <div id="ai-prompt-helper" className="grid min-w-0 gap-2.5">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="หมวดหมู่ตัวอย่างคำสั่ง">
            {promptCategories.map(category => {
              const active = promptCategory === category.value
              return <button
                key={category.value}
                type="button"
                disabled={busy}
                aria-pressed={active}
                onClick={() => setPromptCategory(category.value)}
                className={cn(
                  'focus-ring cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
                  active
                    ? 'border-violet-600 bg-violet-600 text-white'
                    : 'border-border bg-card text-muted-foreground hover:border-violet-400/50 hover:text-foreground',
                )}
              >
                {category.label} ({countPromptExamples(category.value)})
              </button>
            })}
          </div>
          <div className="grid max-h-56 gap-2 overflow-y-auto overscroll-contain pr-0.5">
            {visibleExamples.map(example => {
              const formatted = formatPromptExample(example, workspace?.subject)
              return <article key={example.id} className="grid min-w-0 gap-2 rounded-xl border border-border/85 bg-card p-3 transition-colors hover:border-violet-400/60">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs font-semibold text-foreground sm:text-[13px]">{example.title}</h3>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{example.hint}</p>
                  </div>
                  <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-medium', taskBadgeTone[example.task])}>
                    {example.task === 'ask' ? 'ครบชุด / ทั่วไป' : tasks[example.task]}
                  </span>
                </div>
                <p className="whitespace-pre-line rounded-lg bg-muted/55 px-2.5 py-2 text-xs leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
                  {formatted}
                </p>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={busy}
                    onClick={async () => {
                      clearNotices()
                      try { await navigator.clipboard.writeText(formatted); setFeedback(`คัดลอกตัวอย่าง “${example.title}” แล้ว`) }
                      catch { setError('กรุณาเลือกข้อความและคัดลอกด้วยตนเอง') }
                    }}
                  >
                    <Copy size={13} />คัดลอก
                  </Button>
                  {hasCustomPrompt ? <>
                    <Button type="button" variant="outline" size="xs" disabled={busy} onClick={() => applyExample(example, 'combine')}>
                      <Plus size={13} />รวมกับที่พิมพ์
                    </Button>
                    <Button type="button" size="xs" disabled={busy} className="bg-violet-600 text-white hover:bg-violet-700" onClick={() => applyExample(example, 'replace')}>
                      วางแทน
                    </Button>
                  </> : <Button type="button" size="xs" disabled={busy} className="bg-violet-600 text-white hover:bg-violet-700" onClick={() => applyExample(example, 'replace')}>
                    ใช้ตัวอย่างนี้
                  </Button>}
                </div>
              </article>
            })}
          </div>
        </div>}
      </section>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="ai-question" className="text-sm font-semibold">{latest ? 'ถามต่อหรือขอปรับคำตอบ' : task === 'ask' ? 'คำถามของคุณ' : 'ข้อมูลที่อยากให้ช่วยร่าง'}</label>
          {workspace && week && <Button type="button" disabled={busy} size="sm" variant="outline" onClick={() => void run(addTopics)}>
            <CalendarDots size={16} />เพิ่มหัวข้อจากปฏิทิน
          </Button>}
        </div>
        <Textarea id="ai-question" ref={questionBox} disabled={busy} rows={latest ? 2 : showPrompts ? 3 : 4} maxLength={maxPromptLength} placeholder={latest ? 'เช่น ขอแนวทางแก้ไขปัญหานี้ที่ทำได้ในสัปดาห์หน้า' : placeholders[task]} value={prompt} onChange={e => { setPrompt(e.target.value); clearNotices() }} />
        <p className="text-xs leading-relaxed text-muted-foreground">เมื่อกดส่ง Google Gemini จะได้รับข้อความ{workspace && ' ระดับชั้น สัปดาห์ วิชาที่แสดง'} และบทสนทนาล่าสุดไม่เกิน {maxTurns} รอบ รวมคำตอบที่แก้ไข ปิดหน้าต่างเพื่อล้างบทสนทนา กรุณาเว้นข้อมูลส่วนตัวของผู้เรียน</p>
      </div>
    </>}
    <Button type="button" disabled={busy} className="bg-violet-600 text-white hover:bg-violet-700" onClick={() => void run(submit)}>
      <PaperPlaneTilt weight="bold" size={17} />{busy ? 'กำลังดำเนินการ…' : settings ? 'ทดสอบและบันทึกคีย์' : 'ส่งให้ผู้ช่วย AI'}
    </Button>
    {busy && !settings && <Button type="button" variant="outline" onClick={close}>ยกเลิกการรอและเก็บคำถามไว้</Button>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {feedback && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{feedback}</p>}
  </div>
}
