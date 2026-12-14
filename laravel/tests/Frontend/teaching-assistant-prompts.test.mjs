import assert from 'node:assert/strict'
import test from 'node:test'
import {
  countPromptExamples,
  filterPromptExamples,
  formatPromptExample,
  mergePromptText,
  promptCategories,
  teachingAssistantTasks,
  teachingPromptExamples,
} from '../../resources/js/lib/teaching-assistant-prompts.ts'

test('prompt examples cover every post-teaching reflection task with unique IDs and valid lengths', () => {
  const taskKeys = Object.keys(teachingAssistantTasks)
  assert.deepEqual(taskKeys, ['ask', 'result', 'problem', 'suggestion'])

  const ids = new Set()
  for (const example of teachingPromptExamples) {
    assert.ok(example.id && !ids.has(example.id), `Duplicate or empty id: ${example.id}`)
    ids.add(example.id)
    assert.ok(taskKeys.includes(example.task), `Unsupported task: ${example.task}`)
    assert.ok(example.title.trim().length > 0)
    assert.ok(example.hint.trim().length > 0)
    assert.ok(example.template.trim().length > 0 && example.template.length <= 10000)
  }

  for (const task of taskKeys) {
    assert.ok(countPromptExamples(task) >= 3, `Expected at least 3 examples for task ${task}`)
  }
  assert.equal(countPromptExamples('all'), teachingPromptExamples.length)
  assert.deepEqual(
    promptCategories.map(category => category.value),
    ['all', 'result', 'problem', 'suggestion', 'ask'],
  )
})

test('filterPromptExamples isolates categories without mutating the catalog', () => {
  const all = filterPromptExamples('all')
  assert.equal(all.length, teachingPromptExamples.length)
  all.pop()
  assert.equal(filterPromptExamples('all').length, teachingPromptExamples.length)

  for (const task of ['result', 'problem', 'suggestion', 'ask']) {
    const items = filterPromptExamples(task)
    assert.ok(items.length > 0)
    assert.ok(items.every(item => item.task === task))
  }
})

test('formatPromptExample substitutes workspace subject cleanly and leaves no raw tokens', () => {
  for (const example of teachingPromptExamples) {
    const withSubject = formatPromptExample(example, '  คณิตศาสตร์  ')
    const withoutSubject = formatPromptExample(example, '   ')
    assert.equal(withSubject.includes('{{topic}}'), false)
    assert.equal(withoutSubject.includes('{{topic}}'), false)
  }

  const onsite = teachingPromptExamples.find(item => item.id === 'result-onsite')
  assert.ok(onsite)
  assert.match(formatPromptExample(onsite, 'คณิตศาสตร์'), /คณิตศาสตร์ — \[ระบุหัวข้อย่อยที่สอน\]/)
  assert.match(formatPromptExample(onsite, ''), /\[ระบุรายวิชา\/หัวข้อที่สอน\]/)
})

test('mergePromptText replaces, combines with existing notes/calendar topics, and enforces max length', () => {
  assert.deepEqual(mergePromptText('ข้อความเดิม', 'ตัวอย่างใหม่', 'replace'), {
    ok: true,
    text: 'ตัวอย่างใหม่',
  })

  assert.deepEqual(mergePromptText('', 'ตัวอย่างใหม่', 'combine'), {
    ok: true,
    text: 'ตัวอย่างใหม่',
  })

  assert.deepEqual(
    mergePromptText('14 ธ.ค. 2569 · คณิตศาสตร์ — เรื่องเซต', 'ช่วยร่างผลการจัดการเรียนรู้', 'combine'),
    {
      ok: true,
      text: 'ช่วยร่างผลการจัดการเรียนรู้\n\n14 ธ.ค. 2569 · คณิตศาสตร์ — เรื่องเซต',
    },
  )

  const oversized = mergePromptText('ก'.repeat(9995), 'ข'.repeat(20), 'combine', 10000)
  assert.equal(oversized.ok, false)
  if (!oversized.ok) {
    assert.match(oversized.error, /10,000/)
  }
})
