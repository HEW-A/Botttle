// 購入・購入履歴APIが返すJSONの型

import type { Product } from './product'

/** GET /api/coins/balance */
export interface CoinBalanceResponse {
  balance: number
}

/** POST /api/purchases/cart が返す購入1件分 */
export interface PurchasedItem {
  purchase_id: string
  chatbot_id: string
  price: number
}

/** POST /api/purchases/cart */
export interface CartPurchaseResponse {
  purchases: PurchasedItem[]
  total: number
  balance: number
}

/** 購入したボットに付けたレビュー。まだ書いていなければ null */
export interface PurchaseReview {
  /** ★の数(1〜5) */
  rating: number
  comment: string | null
  reviewed_at: string
}

/** GET /api/purchases の1件分(購入日時の新しい順) */
export interface PurchaseHistoryItem extends Product {
  purchase_id: string
  /** 購入日時(DBの列名の綴りのまま) */
  purchsed_at: string
  payment_method: string
  review: PurchaseReview | null
  /** 購入のとき実際に支払った金額。price(今の商品の価格)とは別の値。記録が無ければ null */
  paid_price: number | null
}
