import { describe, expect, it } from 'vitest'
import type { RankedProduct } from '../../types/product'
import {
  RANKING_KINDS,
  formatRatingAvg,
  formatRatingSummary,
  rankingMetric,
  rankingSearchLink,
} from '../../app/utils/ranking'
import { rankMockProducts } from '../../app/composables/useProductRanking'

function product(overrides: Partial<RankedProduct> = {}): RankedProduct {
  return {
    chatbot_id: '00000000-0000-0000-0000-000000000001',
    bot_name: 'テストボット',
    price: 500,
    description: null,
    thumbnail_url: null,
    category_id: 1,
    username: 'taro',
    category_name: '学習・教育型',
    purchase_count: 1234,
    review_count: 42,
    rating_avg: 4.6,
    high_rating_count: 38,
    popularity_score: 1272,
    ...overrides,
  }
}

describe('RANKING_KINDS', () => {
  it('人気・売れ筋・高評価の順に並ぶ', () => {
    expect(RANKING_KINDS.map((k) => k.sort)).toEqual(['popular', 'purchases', 'rating'])
  })
})

describe('rankingSearchLink', () => {
  it('同じ並び順の検索画面へのリンクにする', () => {
    expect(rankingSearchLink('purchases')).toEqual({ path: '/search', query: { sort: 'purchases' } })
  })
})

describe('formatRatingAvg', () => {
  it('小数1桁にする(API が数値でも文字列でも)', () => {
    expect(formatRatingAvg(4.6)).toBe('4.6')
    expect(formatRatingAvg(5)).toBe('5.0')
    expect(formatRatingAvg('4.7')).toBe('4.7')
  })

  it('レビューが無い(null)なら null', () => {
    expect(formatRatingAvg(null)).toBeNull()
    expect(formatRatingAvg(undefined)).toBeNull()
  })
})

describe('formatRatingSummary', () => {
  it('★平均と件数', () => {
    expect(formatRatingSummary(product())).toBe('4.6(42件)')
  })

  it('レビューが無ければ「レビューなし」', () => {
    expect(formatRatingSummary(product({ review_count: 0, rating_avg: null }))).toBe('レビューなし')
  })
})

describe('rankingMetric', () => {
  it('人気順はスコアと内訳', () => {
    expect(rankingMetric(product(), 'popular')).toEqual({
      label: '人気スコア',
      value: '1,272',
      sub: '購入 1,234・高評価 38',
    })
  })

  it('人気スコアが小数なら1桁まで', () => {
    expect(rankingMetric(product({ popularity_score: 12.345 }), 'popular').value).toBe('12.3')
  })

  it('売れ筋は購入回数', () => {
    expect(rankingMetric(product(), 'purchases')).toEqual({ label: '購入', value: '1,234回', sub: '' })
  })

  it('高評価は★平均とレビュー数', () => {
    expect(rankingMetric(product(), 'rating')).toEqual({ label: '★平均', value: '4.6', sub: '42件のレビュー' })
  })
})

describe('rankMockProducts(モックの並べ替え)', () => {
  const bots = [
    product({ chatbot_id: 'a', purchase_count: 3, review_count: 3, rating_avg: 4.7, high_rating_count: 3 }),
    product({ chatbot_id: 'b', purchase_count: 5, review_count: 2, rating_avg: 2.5, high_rating_count: 0 }),
    product({ chatbot_id: 'c', purchase_count: 1, review_count: 1, rating_avg: 5, high_rating_count: 1 }),
    product({ chatbot_id: 'd', purchase_count: 4, review_count: 0, rating_avg: null, high_rating_count: 0 }),
    product({ chatbot_id: 'e', purchase_count: 0, review_count: 0, rating_avg: null, high_rating_count: 0 }),
  ]
  const ids = (list: RankedProduct[]) => list.map((p) => p.chatbot_id)

  it('人気順はスコア(購入数 + ★4以上の数)の高い順で、0点は出ない', () => {
    const ranked = rankMockProducts(bots, 'popular', 10)
    expect(ids(ranked)).toEqual(['a', 'b', 'd', 'c'])
    expect(ranked[0]!.popularity_score).toBe(6)
  })

  it('売れ筋は購入数の多い順で、購入0件は出ない', () => {
    expect(ids(rankMockProducts(bots, 'purchases', 10))).toEqual(['b', 'd', 'a', 'c'])
  })

  it('高評価はレビュー3件以上だけ', () => {
    expect(ids(rankMockProducts(bots, 'rating', 10))).toEqual(['a'])
  })

  it('limit 件までにする', () => {
    expect(ids(rankMockProducts(bots, 'purchases', 2))).toEqual(['b', 'd'])
  })
})
