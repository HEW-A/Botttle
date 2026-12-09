// バックエンドの「作成したボットの一覧API」が返すJSONの型
// (backend/users/routes.py の get_created_bots に対応)

/** GET /api/users/<user_id>/bots の bots の1件分 */
export interface CreatedBot {
  chatbot_id: string
  bot_name: string
  /** サイト内通貨(BC)での価格。下書きでは未設定(null)もありうる */
  price: number | null
  thumbnail_url: string | null
  category_id: number | null
  category_name: string | null
  /** true: 出品中 / false: 下書き(本人にだけ返る) */
  is_listed: boolean
  updated_at: string
  sales_count: number
}

/** GET /api/users/<user_id>/bots */
export interface CreatedBotsResponse {
  username: string
  /** ログイン中のユーザー本人の一覧か。false のときは出品中のボットだけが返る */
  is_self: boolean
  bots: CreatedBot[]
}

/** 作成したボット画面のタブ */
export type CreatedBotsTab = 'listed' | 'draft'
