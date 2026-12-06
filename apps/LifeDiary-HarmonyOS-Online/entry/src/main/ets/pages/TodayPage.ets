import { common } from '@kit.AbilityKit'
import { preferences } from '@kit.ArkData'
import { DiaryEntry } from '../models/LifeModels'
import { LifeApiService } from '../services/LifeApiService'
import { PassportService } from '../services/PassportService'
import { LifeStore, PreferencesLifePersistence } from '../stores/LifeStore'
import { LifeDiaryDesignTokens, PageHeading } from '../components/LifeComponents'
import { LedgerEntry } from '../models/LedgerModels'
import {
  ToolKind, ToolRecord, RecordOptions, createRecord, dayKey, ofDay,
  planProgress, recentDays, serialize, deserialize
} from '../models/LifeToolLog'

@Component export struct TodayPage {
  @State title: string = ''
  @State body: string = ''
  @State mood: number = 3
  @State notice: string = '数据先保存在本机'
  @State section: number = 0
  @State toolInput: string = ''
  @State toolCost: string = ''
  @State records: ToolRecord[] = []
  @State revision: number = 0
  private context: common.UIAbilityContext = getContext(this) as common.UIAbilityContext
  private store: LifeStore = new LifeStore(new PreferencesLifePersistence(this.context), new LifeApiService())
  private passport: PassportService = new PassportService(this.context)

  aboutToAppear(): void { this.loadTools() }

  private loadTools(): void {
    preferences.getPreferences(this.context, 'daily_tools').then((store: preferences.Preferences) => {
      const raw = store.getSync('tools_v2', '') as string
      if (raw && raw.length > 0) {
        this.records = deserialize(raw)
      } else {
        const migrated: ToolRecord[] = []
        const today = dayKey()
        const legacy: [string, ToolKind][] = [['plans', ToolKind.PLAN], ['schedule', ToolKind.COURSE], ['meals', ToolKind.MEAL]]
        for (const entry of legacy) {
          const source = store.getSync(entry[0], '[]') as string
          try {
            const values = JSON.parse(source) as string[]
            values.forEach((value: string, index: number) => {
              const options: RecordOptions = {
                id: `legacy-${entry[0]}-${today}-${index}`, createdAt: `${today}T00:00:00.000Z`
              }
              migrated.push(createRecord(entry[1], value, today, options))
            })
          } catch (_) {}
        }
        this.records = migrated
        if (migrated.length > 0) this.saveTools()
      }
      this.revision += 1
    }).catch(() => {})
  }

  private saveTools(): void {
    preferences.getPreferences(this.context, 'daily_tools').then((store: preferences.Preferences) => {
      store.putSync('tools_v2', serialize(this.records))
      store.flush()
    }).catch(() => {})
  }

  private currentKind(): ToolKind {
    if (this.section === 1) { return ToolKind.PLAN }
    if (this.section === 2) { return ToolKind.COURSE }
    if (this.section === 3) { return ToolKind.MEAL }
    return ToolKind.STATE
  }

  private currentItems(): ToolRecord[] {
    return ofDay(this.records, dayKey()).filter((r: ToolRecord) => r.kind === this.currentKind())
  }

  private addTool(): void {
    const value = this.toolInput.trim()
    if (value.length === 0) return
    const cost = this.mealCost()
    if (this.section === 3 && this.toolCost.trim().length > 0 && cost === null) {
      this.notice = '请输入大于 0 且不超过两位小数的花费。'
      return
    }
    let options: RecordOptions = { amount: cost === null ? 0 : cost }
    if (this.section === 4) { options.mood = Number(value) }
    const text = this.section === 4 ? '今日状态' : value
    this.records = [...this.records, createRecord(this.currentKind(), text, dayKey(), options)]
    this.toolInput = ''
    this.toolCost = ''
    this.saveTools()
    this.revision += 1
    if (this.section === 3 && cost !== null && cost > 0) {
      this.addMealLedger(cost, value).catch(() => { this.notice = '饮食已记录，但账本写入失败。' })
    } else {
      this.notice = '已添加记录。'
    }
  }

  private mealCost(): number | null {
    if (this.section !== 3 || this.toolCost.trim().length === 0) { return null }
    const value = Math.round(Number(this.toolCost) * 100) / 100
    if (!Number.isFinite(value) || value <= 0 || value > 999999999) { return null }
    return value
  }

  private async addMealLedger(amount: number, note: string): Promise<void> {
    const store = await preferences.getPreferences(this.context, 'life_ledger')
    let entries: LedgerEntry[] = []
    try { entries = JSON.parse(await store.get('entries', '[]') as string) as LedgerEntry[] } catch (_) { entries = [] }
    const now = new Date().toISOString()
    const entry: LedgerEntry = {
      id: `meal-${Date.now()}`, type: 'expense', category: 'food', amount: amount,
      note: note.slice(0, 120), occurredAt: now, updatedAt: now, revision: 1
    }
    await store.put('entries', JSON.stringify(entries))
    await store.flush()
    this.notice = '已记录，花费已同步进账本。'
  }

  private removeTool(id: string): void {
    this.records = this.records.filter((r: ToolRecord) => r.id !== id)
    this.saveTools()
    this.revision += 1
  }

  private togglePlan(id: string): void {
    this.records = this.records.map((r: ToolRecord) => {
      if (r.id !== id) { return r }
      const options: RecordOptions = {
        id: r.id, createdAt: r.createdAt, done: !r.done, amount: r.amount, note: r.note, mood: r.mood === null ? undefined : r.mood
      }
      return createRecord(r.kind, r.text, r.date, options)
    })
    this.saveTools()
    this.revision += 1
  }

  private recentLines(): string[] {
    return recentDays(this.records, 7).filter((s) => s.total > 0).reverse().map((slot) =>
      `${slot.date} · 计划 ${slot.plan} · 课程 ${slot.course} · 饮食 ${slot.meal}${slot.state !== null ? ` · 状态 ${slot.state}/10` : ''}`)
  }

  private save(): void {
    if (this.body.trim().length === 0) return
    this.passport.token().then((token: string) => this.store.saveDiary(new DiaryEntry(`${Date.now()}`, this.title.trim() || '今天', this.body.trim(), this.mood), token))
      .then(() => { this.title = ''; this.body = ''; this.notice = this.store.pendingSyncCount > 0 ? '已保存在本机 · 等待同步' : '已保存并同步' })
      .catch(() => this.notice = '暂时无法保存')
  }

  build() {
    Column() {
      Row() { ForEach(['快记', '计划', '课程', '饮食', '状态'], (label: string, index: number) => {
        Button(label).layoutWeight(1).fontSize(12).margin({ right: index < 4 ? 5 : 0 }).backgroundColor(this.section === index ? LifeDiaryDesignTokens.pine : '#E4EAE6').fontColor(this.section === index ? Color.White : LifeDiaryDesignTokens.ink).onClick(() => this.section = index)
      }) }.width('100%').margin({ bottom: 18 })
      if (this.section === 0) {
        PageHeading('今天，也值得被记住', '不用完整，不必漂亮。先留下此刻。')
        TextInput({ text: this.title, placeholder: '一句标题' }).onChange((value: string) => this.title = value).backgroundColor(LifeDiaryDesignTokens.card)
        TextArea({ text: this.body, placeholder: '此刻发生了什么？' }).onChange((value: string) => this.body = value).height(130).margin({ top: 10 }).backgroundColor(LifeDiaryDesignTokens.card)
        Text(`今天的状态 · ${this.mood}/5`).fontSize(13).fontColor(LifeDiaryDesignTokens.muted).margin({ top: 14 }).width('100%')
        Slider({ value: this.mood, min: 1, max: 5, step: 1 }).onChange((value: number) => this.mood = value)
        Button('保存到个人日记').width('100%').height(50).backgroundColor(LifeDiaryDesignTokens.pine).onClick(() => this.save())
        Text(this.notice).fontSize(12).fontColor(LifeDiaryDesignTokens.muted).margin({ top: 10 }).width('100%')
      } else {
        PageHeading(this.section === 1 ? '今日计划' : this.section === 2 ? '课程表' : this.section === 3 ? '饮食记录' : '今天的状态',
          this.section === 3 ? '填写花费会同步记一笔餐饮支出，记录不替代医疗或营养建议。' : '记录会留下来，不再随日期翻页而消失。')
        Row() {
          TextInput({ text: this.toolInput, placeholder: this.section === 1 ? '添加要做的事' : this.section === 2 ? '例如：08:00 数学' : this.section === 3 ? '这一餐吃了什么' : '今天的状态（0-10）' })
            .onChange((value: string) => this.toolInput = value).layoutWeight(1)
          if (this.section === 3) {
            TextInput({ text: this.toolCost, placeholder: '花费' }).onChange((value: string) => this.toolCost = value).width(90)
          }
          Button('添加').margin({ left: 8 }).onClick(() => this.addTool())
        }.width('100%')
        Text(this.notice).fontSize(12).fontColor(LifeDiaryDesignTokens.muted).margin({ top: 8 }).width('100%')
        List() { ForEach(this.currentItems(), (item: ToolRecord) => {
          ListItem() { Row() {
            if (item.kind === ToolKind.PLAN) {
              Text(item.done ? '✓' : '○').fontSize(18).onClick(() => this.togglePlan(item.id))
            }
            Text(item.text).layoutWeight(1)
            Button('删除').fontSize(12).backgroundColor(Color.Transparent).fontColor(LifeDiaryDesignTokens.muted).onClick(() => this.removeTool(item.id))
          }.padding(13).backgroundColor(LifeDiaryDesignTokens.card).borderRadius(14) }.margin({ top: 8 })
        }, (item: ToolRecord) => item.id) }.layoutWeight(1).width('100%')
        Text('最近的日子').fontSize(16).fontWeight(FontWeight.Medium).margin({ top: 14 }).width('100%')
        ForEach(this.recentLines(), (line: string) => {
          Text(line).fontSize(12).fontColor(LifeDiaryDesignTokens.muted).width('100%').margin({ top: 4 })
        }, (line: string) => line)
      }
    }.padding(18).width('100%').height('100%').backgroundColor(LifeDiaryDesignTokens.paper)
  }
}
