import { describe, expect, it } from 'vitest'
import type { CreatedBot } from '../../types/createdBot'
import {
  formatCreatedBotDate,
  resolveCreatedBotsTab,
  splitCreatedBots,
  createdBotToProduct,
  salesRows,
} from '../../app/utils/createdBot'

const listedBot: CreatedBot = {
  chatbot_id: 'bot-a',
  bot_name: '領収書仕分けボット',
  price: 500,
  thumbnail_url: 'https://example.com/a.png',
  category_id: 1,
  category_name: '仕事・キャリア型',
  is_listed: true,
  updated_at: '2026-12-05T00:00:00+00:00',
  sales_count: 12,
  purchase_count: 12,
}

const draftBot: CreatedBot = {
  ...listedBot,
  chatbot_id: 'bot-b',
  bot_name: '問い合わせ対応ボット',
  price: null,
  category_id: null,
  category_name: null,
  is_listed: false,
  sales_count: 0,
}

describe('splitCreatedBots', () => {
  it('出品中と下書きに分け、順番は変えない', () => {
    const second = { ...listedBot, chatbot_id: 'bot-c' }
    expect(splitCreatedBots([listedBot, draftBot, second])).toEqual({
      listed: [listedBot, second],
      drafts: [draftBot],
    })
  })
})

describe('resolveCreatedBotsTab', () => {
  it('?tab の指定があればそれを使う', () => {
    expect(resolveCreatedBotsTab('draft', { listed: 3, drafts: 0 })).toBe('draft')
    expect(resolveCreatedBotsTab('listed', { listed: 0, drafts: 2 })).toBe('listed')
  })

  it('指定が無ければ出品中', () => {
    expect(resolveCreatedBotsTab(undefined, { listed: 3, drafts: 2 })).toBe('listed')
    expect(resolveCreatedBotsTab(undefined, { listed: 0, drafts: 0 })).toBe('listed')
  })

  it('指定が無く、出品中が0件で下書きがあれば下書き', () => {
    expect(resolveCreatedBotsTab(undefined, { listed: 0, drafts: 2 })).toBe('draft')
  })

  it('知らない値は指定なしとして扱う', () => {
    expect(resolveCreatedBotsTab('foo', { listed: 0, drafts: 1 })).toBe('draft')
    expect(resolveCreatedBotsTab(['draft'], { listed: 1, drafts: 1 })).toBe('listed')
  })
})

describe('formatCreatedBotDate', () => {
  it('日本時間の日付にする', () => {
    // UTC の 12/4 15:00 は日本時間の 12/5 0:00
    expect(formatCreatedBotDate('2026-12-04T15:00:00+00:00')).toBe('2026/12/05')
  })

  it('日付として読めなければ空文字', () => {
    expect(formatCreatedBotDate('not-a-date')).toBe('')
  })
})

describe('createdBotToProduct', () => {
  it('商品カードに渡す形にする', () => {
    expect(createdBotToProduct(listedBot, '太郎')).toEqual({
      chatbot_id: 'bot-a',
      bot_name: '領収書仕分けボット',
      price: 500,
      description: null,
      thumbnail_url: 'https://example.com/a.png',
      category_id: 1,
      username: '太郎',
      category_name: '仕事・キャリア型',
      purchase_count: 12,
    })
  })
})

describe('salesRows', () => {
  it('出品中のボットを、売れた数が多い順に並べる', () => {
    const few = { ...listedBot, chatbot_id: 'few', sales_count: 3 }
    const many = { ...listedBot, chatbot_id: 'many', sales_count: 30 }
    expect(salesRows([few, many]).map((bot) => bot.chatbot_id)).toEqual(['many', 'few'])
  })

  it('売れた数が同じなら、APIの順(更新が新しい順)のまま', () => {
    const first = { ...listedBot, chatbot_id: 'first', sales_count: 0 }
    const second = { ...listedBot, chatbot_id: 'second', sales_count: 0 }
    expect(salesRows([first, second]).map((bot) => bot.chatbot_id)).toEqual(['first', 'second'])
  })

  it('売れたことのない下書きは除き、売れたことのある下書きは残す', () => {
    const delisted = { ...draftBot, chatbot_id: 'delisted', sales_count: 2 }
    expect(salesRows([draftBot, delisted]).map((bot) => bot.chatbot_id)).toEqual(['delisted'])
  })
})
