import { describe, expect, it } from 'vitest'
import type { CreatedBot } from '../../types/createdBot'
import {
  formatCreatedBotDate,
  missingListingFields,
  resolveCreatedBotsTab,
  splitCreatedBots,
  createdBotToProduct,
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

describe('missingListingFields', () => {
  it('価格とカテゴリが未設定なら両方を返す', () => {
    expect(missingListingFields({ price: null, category_id: null })).toEqual(['価格', 'カテゴリ'])
  })

  it('0円は設定済みとして扱う', () => {
    expect(missingListingFields({ price: 0, category_id: 1 })).toEqual([])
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
    })
  })
})
