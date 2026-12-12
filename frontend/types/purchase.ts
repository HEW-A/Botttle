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
