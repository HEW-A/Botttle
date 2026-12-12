// バックエンドの「ユーザーのプロフィールAPI」が返すJSONの型
// (backend/users/routes.py の _build_profile、update_profile に対応)

/** GET /api/users/<user_id> */
export interface UserProfile {
  user_id: string
  username: string
  /** 自己紹介。未登録なら null */
  developer_profile: string | null
  profile_image_url: string | null
  created_at: string
  /** ログイン中のユーザー本人のプロフィールか */
  is_self: boolean
  stats: {
    /** 出品中のボットの数 */
    listed_count: number
    /** 作ったボットが売れた数 */
    sold_count: number
    /** BotArena の通算の勝ち数・負け数 */
    wins: number
    losses: number
  }
  /** 所持コイン(本人にだけ返る) */
  coin_balance?: number
  /** 購入したボットの数(本人にだけ返る) */
  purchase_count?: number
}

/** PATCH /api/users/<user_id> */
export interface UserProfileUpdateResult {
  username: string
  developer_profile: string | null
}
