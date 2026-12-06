import { CommunityPost } from '../models/LifeModels'
import { LifeApiService } from '../services/LifeApiService'
import { LifeDiaryDesignTokens, PageHeading } from '../components/LifeComponents'

@Component
export struct CommunityPage {
  @State private posts: CommunityPost[] = []
  @State private status: string = ''
  @State private loading: boolean = false
  private api: LifeApiService = new LifeApiService()

  aboutToAppear(): void { this.load() }

  private load(): void {
    if (this.loading) return
    this.loading = true
    this.status = '正在读取公共日记…'
    this.api.posts().then((posts: CommunityPost[]) => {
      this.posts = posts
      this.status = posts.length === 0 ? '目前还没有公共日记。' : ''
    }).catch(() => {
      this.status = '公共日记暂时无法读取，请重试。'
    }).finally(() => this.loading = false)
  }

  build() {
    Column({ space: 12 }) {
      PageHeading('公共日记', '你可以在个人日记里选择分享公开副本。')
      Row() {
        Text(this.status).fontSize(13).fontColor(LifeDiaryDesignTokens.muted).layoutWeight(1)
        Button('刷新').enabled(!this.loading).backgroundColor(LifeDiaryDesignTokens.pine).onClick(() => this.load())
      }.width('100%')
      List({ space: 10 }) {
        ForEach(this.posts, (post: CommunityPost) => {
          ListItem() {
            Column({ space: 8 }) {
              Text(post.authorName).fontSize(13).fontWeight(FontWeight.Medium).width('100%')
              Text(post.body).fontSize(16).width('100%')
            }.padding(15).width('100%').backgroundColor(LifeDiaryDesignTokens.card).borderRadius(14)
          }
        }, (post: CommunityPost) => post.id)
      }.layoutWeight(1).width('100%')
    }.padding(18).width('100%').height('100%').backgroundColor(LifeDiaryDesignTokens.paper)
  }
}
