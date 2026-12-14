import { getErrorStatus } from './cart'

/** 通信エラーやサーバーエラーなど、利用者に原因を伝えられないときの文言 */
export const FAVORITE_GENERIC_ERROR = 'お気に入りの操作に失敗しました。時間をおいて再度お試しください'

const ERROR_MESSAGES: Record<number, string> = {
  401: 'ログインが必要です',
  404: '商品が見つかりません',
}

/** お気に入りAPIのエラーを、画面(トースト)に出す文言にする */
export function favoriteErrorMessage(error: unknown): string {
  const status = getErrorStatus(error)
  return (status !== undefined && ERROR_MESSAGES[status]) || FAVORITE_GENERIC_ERROR
}
