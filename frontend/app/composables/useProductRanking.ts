import type { MaybeRefOrGetter } from 'vue'
import type { RankedProduct, RankingSort } from '../../types/product'

// 商品のランキングを取得する composable。
//
// TODO: ランキングAPI(GET /api/products/ranking?sort=...&limit=...)ができたら、
//   useFetch<RankedProduct[]>('/api/products/ranking', { baseURL, query: { sort, limit }, default: () => [] })
//   に置き換える。戻り値の形(data / status / error)は useFetch に合わせてあるので、画面側は変えなくてよい。
//   それまでは下のモックデータを、API と同じルールで並べて返す。

/** 高評価順に載せるのに必要なレビュー数(★5が1件だけのボットが1位にならないようにする) */
const MIN_REVIEWS = 3
/** 人気スコア = 購入数 × PURCHASE_WEIGHT + ★4以上のレビュー数 × HIGH_RATING_WEIGHT(係数は仮) */
const PURCHASE_WEIGHT = 1
const HIGH_RATING_WEIGHT = 1

type MockBot = Omit<RankedProduct, 'popularity_score'>

function mockBot(
  n: number,
  bot: Pick<MockBot, 'bot_name' | 'price' | 'description' | 'category_id' | 'category_name' | 'username'>,
  stats: Pick<MockBot, 'purchase_count' | 'review_count' | 'rating_avg' | 'high_rating_count'>,
): MockBot {
  return {
    chatbot_id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    thumbnail_url: null,
    ...bot,
    ...stats,
  }
}

const MOCK_BOTS: MockBot[] = [
  mockBot(
    1,
    { bot_name: '英語添削コーチ「Lingo」', price: 800, description: '英作文を添削して、より自然な表現を提案します。', category_id: 1, category_name: '学習・教育型', username: 'lingo_lab' },
    { purchase_count: 128, review_count: 42, rating_avg: 4.6, high_rating_count: 38 },
  ),
  mockBot(
    2,
    { bot_name: 'レシピ相談AI「ごはん係」', price: 300, description: '冷蔵庫の食材から献立を考えます。', category_id: 2, category_name: '生活・暮らし型', username: 'kitchen_ai' },
    { purchase_count: 210, review_count: 35, rating_avg: 4.1, high_rating_count: 26 },
  ),
  mockBot(
    3,
    { bot_name: '面接練習パートナー', price: 1200, description: '志望先に合わせた模擬面接と振り返りをします。', category_id: 3, category_name: '就活・キャリア型', username: 'career_bot' },
    { purchase_count: 86, review_count: 30, rating_avg: 4.8, high_rating_count: 29 },
  ),
  mockBot(
    4,
    { bot_name: '社内FAQ自動応答くん', price: 2500, description: '社内規程のPDFをもとに質問へ答えます。', category_id: 4, category_name: 'カスタマーサポート型', username: 'sapo_lab' },
    { purchase_count: 64, review_count: 12, rating_avg: 4.3, high_rating_count: 10 },
  ),
  mockBot(
    5,
    { bot_name: 'プログラミング先生', price: 500, description: 'エラーの原因をやさしく説明します。', category_id: 1, category_name: '学習・教育型', username: 'taro' },
    { purchase_count: 150, review_count: 18, rating_avg: 3.9, high_rating_count: 11 },
  ),
  mockBot(
    6,
    { bot_name: '旅のしおり作成AI', price: 400, description: '行き先と日数から旅程を組み立てます。', category_id: 5, category_name: '旅行・おでかけ型', username: 'tabi_note' },
    { purchase_count: 97, review_count: 22, rating_avg: 4.4, high_rating_count: 18 },
  ),
  mockBot(
    7,
    { bot_name: '日記ふりかえりBot', price: 100, description: '一日の出来事を聞いて、ふりかえりを手伝います。', category_id: 2, category_name: '生活・暮らし型', username: 'hibi' },
    { purchase_count: 45, review_count: 9, rating_avg: 4.7, high_rating_count: 8 },
  ),
  mockBot(
    8,
    { bot_name: '契約書チェック補助', price: 3000, description: '契約書の気をつけたい条項を洗い出します。', category_id: 6, category_name: 'ビジネス型', username: 'legal_mate' },
    { purchase_count: 38, review_count: 6, rating_avg: 4.5, high_rating_count: 5 },
  ),
  mockBot(
    9,
    { bot_name: '筋トレメニュー相談', price: 200, description: '目標と器具に合わせてメニューを提案します。', category_id: 7, category_name: '健康・フィットネス型', username: 'fit_go' },
    { purchase_count: 120, review_count: 25, rating_avg: 3.6, high_rating_count: 9 },
  ),
  mockBot(
    10,
    { bot_name: '歴史ものしり博士', price: 300, description: '歴史の出来事を背景からていねいに解説します。', category_id: 1, category_name: '学習・教育型', username: 'rekishi' },
    // レビューが3件未満なので、高評価ランキングには出ない
    { purchase_count: 52, review_count: 2, rating_avg: 5.0, high_rating_count: 2 },
  ),
  mockBot(
    11,
    { bot_name: '家計簿アドバイザー', price: 600, description: '支出の傾向を見て節約のヒントを出します。', category_id: 2, category_name: '生活・暮らし型', username: 'kakeibo' },
    // 購入もレビューも無いので、どのランキングにも出ない
    { purchase_count: 0, review_count: 0, rating_avg: null, high_rating_count: 0 },
  ),
]

/** モックデータを API と同じルールで絞り込み・並べ替える(テストからも使う) */
export function rankMockProducts(products: MockBot[], sort: RankingSort, limit: number): RankedProduct[] {
  const scored: RankedProduct[] = products.map((p) => ({
    ...p,
    popularity_score: p.purchase_count * PURCHASE_WEIGHT + p.high_rating_count * HIGH_RATING_WEIGHT,
  }))
  const rating = (p: RankedProduct) => p.rating_avg ?? -1

  const filtered = scored.filter((p) => {
    if (sort === 'popular') return p.popularity_score > 0
    if (sort === 'purchases') return p.purchase_count > 0
    return p.review_count >= MIN_REVIEWS
  })
  filtered.sort((a, b) => {
    if (sort === 'popular') return b.popularity_score - a.popularity_score || b.purchase_count - a.purchase_count
    if (sort === 'purchases') return b.purchase_count - a.purchase_count || rating(b) - rating(a)
    return rating(b) - rating(a) || b.review_count - a.review_count
  })
  return filtered.slice(0, limit)
}

/** 商品のランキング。集計の対象がない商品(購入なし・レビュー不足)は含まれないので、limit より少ないこともある */
export function useProductRanking(sort: MaybeRefOrGetter<RankingSort>, limit: MaybeRefOrGetter<number>) {
  const data = computed(() => rankMockProducts(MOCK_BOTS, toValue(sort), toValue(limit)))
  const status = ref<'idle' | 'pending' | 'success' | 'error'>('success')
  const error = ref<Error | null>(null)
  return { data, status, error }
}
