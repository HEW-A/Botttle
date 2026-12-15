// バックエンドの「お気に入りAPI」が返すJSONの型
// (backend/favorites/routes.py の _to_favorite_item に対応)

/** GET /api/favorites の1件分(お気に入りに登録した日時の新しい順) */
export interface FavoriteItem {
  chatbot_id: string
  bot_name: string
  /** サイト内通貨(BC)での価格。未設定(null)もありうる */
  price: number | null
  description: string | null
  thumbnail_url: string | null
  /** 出品者のユーザー名 */
  username: string | null
  category_name: string | null
  /** お気に入りに登録した日時 */
  added_at: string
}
