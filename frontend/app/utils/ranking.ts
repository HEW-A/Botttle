import type { RankedProduct, RankingSort } from '../../types/product'

// ランキング画面で使う定義と表示用の変換

export interface RankingKind {
  sort: RankingSort
  /** ジャンプリンクに出す短い名前 */
  label: string
  /** セクションの見出し */
  title: string
  /** 並び順の説明 */
  description: string
}

/**
 * ランキングの種類(表示順)。説明文の並び順・最低件数は、composables/useProductRanking.ts の
 * モック(API ができたら API 側)のルールに合わせて書いている。ルールを変えたらここの文言も直す
 */
export const RANKING_KINDS: readonly RankingKind[] = [
  {
    sort: 'popular',
    label: '人気',
    title: '人気ランキング',
    description: '購入数と、★4以上のレビュー数を合わせたスコアの高い順です。',
  },
  {
    sort: 'purchases',
    label: '売れ筋',
    title: '売れ筋ランキング',
    description: 'これまでに購入された回数が多い順です。',
  },
  {
    sort: 'rating',
    label: '高評価',
    title: '高評価ランキング',
    description: 'レビューが3件以上あるボットを、★の平均が高い順に並べています。',
  },
]

/** ランキングのトップに出す件数(各種類) */
export const RANKING_TOP_COUNT = 3

/**
 * 「すべて見る」の行き先。同じ条件で並べた検索画面(/search?sort=...)に送る。
 * TODO: 検索画面に並び替え(sort)が入るまでは、sort は無視されて新着順で表示される
 */
export function rankingSearchLink(sort: RankingSort) {
  return { path: '/search', query: { sort } }
}

/** ★の平均を「4.6」の形にする。レビューが無ければ null */
export function formatRatingAvg(ratingAvg: number | string | null | undefined): string | null {
  if (ratingAvg === null || ratingAvg === undefined) return null
  const value = Number(ratingAvg)
  return Number.isFinite(value) ? value.toFixed(1) : null
}

function formatCount(value: number | string): string {
  return Number(value).toLocaleString('ja-JP')
}

/** そのランキングの決め手になる数字(カードで大きく出す) */
export interface RankingMetric {
  label: string
  value: string
  /** 補足(空なら出さない) */
  sub: string
}

export function rankingMetric(product: RankedProduct, sort: RankingSort): RankingMetric {
  switch (sort) {
    case 'purchases':
      return { label: '購入', value: `${formatCount(product.purchase_count)}回`, sub: '' }
    case 'rating':
      return {
        label: '★平均',
        value: formatRatingAvg(product.rating_avg) ?? '-',
        sub: `${formatCount(product.review_count)}件のレビュー`,
      }
    case 'popular':
      return {
        label: '人気スコア',
        // 係数が小数になっても見やすいよう、小数1桁までにする
        value: (Math.round(Number(product.popularity_score) * 10) / 10).toLocaleString('ja-JP'),
        sub: `購入 ${formatCount(product.purchase_count)}・高評価 ${formatCount(product.high_rating_count)}`,
      }
  }
}

/** ★平均とレビュー件数を「4.6(42件)」の形にする。レビューが無ければ「レビューなし」 */
export function formatRatingSummary(product: RankedProduct): string {
  const avg = formatRatingAvg(product.rating_avg)
  if (avg === null || Number(product.review_count) === 0) return 'レビューなし'
  return `${avg}(${formatCount(product.review_count)}件)`
}
