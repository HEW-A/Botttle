// バックエンドの「購入履歴API」が返すJSONの型
// (backend/purchases/routes.py の _to_purchase に対応)

import type { Product } from './product'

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
