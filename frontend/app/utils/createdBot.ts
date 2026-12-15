import type { CreatedBot, CreatedBotsTab } from '../../types/createdBot'
import type { Product } from '../../types/product'

/** 出品中と下書きに分ける(並び順はAPIの順=更新が新しい順のまま) */
export function splitCreatedBots(bots: CreatedBot[]): { listed: CreatedBot[]; drafts: CreatedBot[] } {
  return {
    listed: bots.filter((bot) => bot.is_listed),
    drafts: bots.filter((bot) => !bot.is_listed),
  }
}

/**
 * 最初に開くタブを決める。
 * URL の ?tab=listed / ?tab=draft があればそれを使い、無ければ出品中。
 * ただし出品中が0件で下書きがあるときは、下書きを開く。
 */
export function resolveCreatedBotsTab(
  queryTab: unknown,
  counts: { listed: number; drafts: number },
): CreatedBotsTab {
  if (queryTab === 'listed' || queryTab === 'draft') return queryTab
  if (counts.listed === 0 && counts.drafts > 0) return 'draft'
  return 'listed'
}

/** 日時を「2026/12/05」の形にする(日本時間) */
export function formatCreatedBotDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tokyo',
  })
}

/** 他の人に見せる一覧で、共通の商品カード(ProductCardGrid)に渡す形に変える */
export function createdBotToProduct(bot: CreatedBot, username: string): Product {
  return {
    chatbot_id: bot.chatbot_id,
    bot_name: bot.bot_name,
    price: bot.price,
    description: null,
    thumbnail_url: bot.thumbnail_url,
    category_id: bot.category_id,
    username,
    category_name: bot.category_name,
    purchase_count: bot.sales_count,
  }
}

/**
 * 売上・出品履歴に並べるボット。
 * 出品中のボットと、出品をやめた(下書きに戻した)が売れたことのあるボットを、売れた数が多い順に返す。
 * 売れた数が同じなら、API の順(更新が新しい順)のまま。
 */
export function salesRows(bots: CreatedBot[]): CreatedBot[] {
  return bots
    .filter((bot) => bot.is_listed || bot.sales_count > 0)
    .map((bot, index) => ({ bot, index }))
    .sort((a, b) => b.bot.sales_count - a.bot.sales_count || a.index - b.index)
    .map(({ bot }) => bot)
}
