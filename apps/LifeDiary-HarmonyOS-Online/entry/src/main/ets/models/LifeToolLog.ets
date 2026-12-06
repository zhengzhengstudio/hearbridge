/**
 * 生活日记统一记录内核（HarmonyOS 在线/离线共享）
 * 与 Web / iOS / Android 语义一致：记录沉淀、可回看、可导出、可合并。
 */
export enum ToolKind { PLAN = 'plan', COURSE = 'course', MEAL = 'meal', STATE = 'state' }

export interface ToolRecord {
  id: string
  kind: ToolKind
  text: string
  date: string
  createdAt: string
  done: boolean
  amount: number
  note: string
  mood: number | null
}

export interface DaySlot {
  date: string
  plan: number
  course: number
  meal: number
  state: number | null
  total: number
}

function boundMood(value: number): number { return Math.min(10, Math.max(0, Math.round(value))) }

export function dayKey(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function shiftDay(key: string, offset: number): string {
  const parts = key.split('-').map((v: string) => Number(v))
  if (parts.length !== 3 || parts.some((v: number) => !isFinite(v))) return ''
  const date = new Date(parts[0], parts[1] - 1, parts[2])
  date.setDate(date.getDate() + offset)
  return dayKey(date)
}

export interface RecordOptions {
  id?: string
  createdAt?: string
  done?: boolean
  amount?: number
  note?: string
  mood?: number
}

export function createRecord(kind: ToolKind, text: string, date: string, options?: RecordOptions): ToolRecord {
  const opt: RecordOptions = options === undefined ? {} : options
  const createdAt: string = opt.createdAt !== undefined ? opt.createdAt : new Date().toISOString()
  const generatedId: string = `tool-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  return {
    id: opt.id !== undefined ? opt.id : generatedId,
    kind: kind,
    text: String(text).slice(0, 2000),
    date: date,
    createdAt: createdAt,
    done: kind === ToolKind.PLAN ? (opt.done === true) : false,
    amount: kind === ToolKind.MEAL ? Math.max(0, Number(opt.amount) || 0) : 0,
    note: opt.note !== undefined ? String(opt.note).slice(0, 160) : '',
    mood: kind === ToolKind.STATE ? boundMood(opt.mood !== undefined ? Number(opt.mood) : 3) : null
  }
}

export function ofDay(records: ToolRecord[], date: string): ToolRecord[] {
  return records.filter((r: ToolRecord) => r.date === date).sort((a: ToolRecord, b: ToolRecord) => a.createdAt.localeCompare(b.createdAt))
}

export function ofKind(records: ToolRecord[], kind: ToolKind): ToolRecord[] {
  return records.filter((r: ToolRecord) => r.kind === kind).sort((a: ToolRecord, b: ToolRecord) => b.createdAt.localeCompare(a.createdAt))
}

export function planProgress(records: ToolRecord[], date: string): number[] {
  const plans = ofDay(records, date).filter((r: ToolRecord) => r.kind === ToolKind.PLAN)
  return [plans.filter((r: ToolRecord) => r.done).length, plans.length]
}

export function mealSpend(records: ToolRecord[], date: string): number {
  return ofDay(records, date).filter((r: ToolRecord) => r.kind === ToolKind.MEAL)
    .reduce((sum: number, r: ToolRecord) => sum + r.amount, 0)
}

export function recentDays(records: ToolRecord[], days: number, now: Date = new Date()): DaySlot[] {
  const count = Math.min(90, Math.max(1, Math.round(days)))
  const today = dayKey(now)
  const slots: DaySlot[] = []
  for (let offset = count - 1; offset >= 0; offset--) {
    slots.push({ date: shiftDay(today, -offset), plan: 0, course: 0, meal: 0, state: null, total: 0 })
  }
  const index = new Map<string, number>()
  slots.forEach((slot: DaySlot, i: number) => index.set(slot.date, i))
  records.forEach((record: ToolRecord) => {
    const i = index.get(record.date)
    if (i === undefined) return
    if (record.kind === ToolKind.STATE) slots[i].state = record.mood
    else if (record.kind === ToolKind.PLAN) slots[i].plan += 1
    else if (record.kind === ToolKind.COURSE) slots[i].course += 1
    else if (record.kind === ToolKind.MEAL) slots[i].meal += 1
    slots[i].total += 1
  })
  return slots
}

export function mergeRecords(local: ToolRecord[], incoming: ToolRecord[]): ToolRecord[] {
  const map = new Map<string, ToolRecord>()
  for (const record of [...local, ...incoming]) {
    const existing = map.get(record.id)
    if (!existing || record.createdAt > existing.createdAt) map.set(record.id, record)
  }
  return Array.from(map.values()).sort((a: ToolRecord, b: ToolRecord) => a.createdAt.localeCompare(b.createdAt))
}

export function serialize(records: ToolRecord[]): string { return JSON.stringify(records) }
export function deserialize(source: string): ToolRecord[] {
  try {
    const parsed = JSON.parse(source) as ToolRecord[]
    return Array.isArray(parsed) ? parsed : []
  } catch (_) { return [] }
}
