import { common } from '@kit.AbilityKit'
import { util } from '@kit.ArkTS'
import { preferences } from '@kit.ArkData'
import { LifeApiService } from '../services/LifeApiService'
import { PassportService } from '../services/PassportService'
import { LedgerEntry } from '../models/LedgerModels'

@Component
export struct LedgerPage {
  @State private entries: LedgerEntry[] = []
  @State private amount: string = ''
  @State private note: string = ''
  @State private income: boolean = false
  @State private busy: boolean = false
  @State private ready: boolean = false
  @State private status: string = ''
  private context: common.UIAbilityContext = getContext(this) as common.UIAbilityContext
  private api: LifeApiService = new LifeApiService()
  private passport: PassportService = new PassportService(this.context)

  aboutToAppear(): void {
    this.load().catch(() => this.status = '无法读取本机账目。')
  }

  private async load(): Promise<void> {
    let store = await preferences.getPreferences(this.context, 'life_ledger')
    let data = await store.get('entries', '[]') as string
    this.entries = JSON.parse(data) as LedgerEntry[]
    this.ready = true
  }

  private async persist(entries: LedgerEntry[]): Promise<void> {
    let store = await preferences.getPreferences(this.context, 'life_ledger')
    await store.put('entries', JSON.stringify(entries))
    await store.flush()
    this.entries = entries
  }

  private async add(): Promise<void> {
    if (!this.ready || this.busy) return
    let amount = Math.round(Number(this.amount) * 100) / 100
    if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999) {
      this.status = '请输入有效金额。'
      return
    }
    let timestamp = new Date().toISOString()
    let entry: LedgerEntry = { id: util.generateRandomUUID(), type: this.income ? 'income' : 'expense',
      category: 'other', amount: amount, note: this.note.trim().slice(0, 120), occurredAt: timestamp,
      updatedAt: timestamp, revision: 1 }
    this.busy = true
    try {
      await this.persist([entry, ...this.entries])
      this.amount = ''
      this.note = ''
      this.status = '已保存到本机。'
    } finally {
      this.busy = false
    }
  }

  private async sync(): Promise<void> {
    if (!this.ready || this.busy) return
    this.busy = true
    this.status = '正在同步…'
    try {
      let token = await this.passport.token()
      if (!token) {
        this.status = '请先绑定通行证。'
        return
      }
      let remote = await this.api.syncLedger(this.entries, token)
      let merged = new Map<string, LedgerEntry>()
      this.entries.forEach((entry: LedgerEntry) => merged.set(entry.id, entry))
      remote.forEach((entry: LedgerEntry) => merged.set(entry.id, entry))
      await this.persist(Array.from(merged.values()).sort((a: LedgerEntry, b: LedgerEntry) =>
        b.occurredAt.localeCompare(a.occurredAt)))
      this.status = '同步完成。'
    } finally {
      this.busy = false
    }
  }

  build() {
    Column({ space: 12 }) {
      Text('记账').fontSize(28).fontWeight(FontWeight.Bold).width('100%')
      Text('账目先保存到本机，可手动与通行证同步。').fontSize(14).fontColor('#626E65').width('100%')
      TextInput({ text: this.amount, placeholder: '金额（元）' }).onChange((value: string) => this.amount = value)
      TextInput({ text: this.note, placeholder: '备注（可选）' }).maxLength(120).onChange((value: string) => this.note = value)
      Row({ space: 8 }) {
        Button(this.income ? '类型：收入' : '类型：支出').backgroundColor('#DDE8E0').fontColor('#244536')
          .onClick(() => this.income = !this.income)
        Button('保存账目').backgroundColor('#315848').enabled(this.ready && !this.busy)
          .onClick(() => this.add().catch(() => this.status = '保存失败，请重试。'))
        Button('同步').backgroundColor('#315848').enabled(this.ready && !this.busy)
          .onClick(() => this.sync().catch(() => this.status = '同步失败，本机账目仍保留。'))
      }.width('100%')
      Text(this.status).fontSize(13).width('100%')
      if (this.ready && this.entries.length === 0) { Text('还没有账目。').fontSize(14).width('100%') }
      List({ space: 8 }) {
        ForEach(this.entries, (entry: LedgerEntry) => {
          ListItem() {
            Row() {
              Text(entry.note || '其他').layoutWeight(1).maxLines(2)
              Text(`${entry.type === 'income' ? '+' : '−'}¥${entry.amount.toFixed(2)}`).fontColor('#315848')
            }.width('100%').padding(14).backgroundColor('#FFFDF8').borderRadius(12)
          }
        }, (entry: LedgerEntry) => entry.id)
      }.layoutWeight(1).width('100%')
    }.padding(18).width('100%').height('100%').backgroundColor('#F7F3E9')
  }
}
