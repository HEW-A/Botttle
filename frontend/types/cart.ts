// バックエンドのカートAPIが返すJSONの型
// (backend/cart/routes.py の _to_cart_item に対応)

/** GET /api/cart の1件分 */
export interface CartItem {
  chatbot_id: string
  bot_name: string
  /** サイト内通貨(BC)での価格。DBでは未設定(null)もありうる */
  price: number | null
  description: string | null
  thumbnail_url: string | null
  /** 出品者のユーザー名 */
  username: string | null
  category_name: string | null
  /** カートに入れた日時(ISO 8601) */
  added_at: string
}
