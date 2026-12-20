import type { CartItem } from '../../types/cart'

// カートAPIのエラーを画面に出す文言にする処理と、合計金額の計算をまとめる。
// $fetch(ofetch)が投げるエラーは、statusCode にHTTPステータス、data にAPIが返したJSON({ error: "..." })が入る。

/** 通信エラーやサーバーエラーなど、利用者に原因を伝えられないときの文言 */
export const CART_GENERIC_ERROR = 'カートの操作に失敗しました。時間をおいて再度お試しください'

// APIがエラー文言を返さなかったときに使う、ステータスごとの文言
const FALLBACK_MESSAGES: Record<number, string> = {
  400: 'この商品はカートに入れられません',
  401: 'ログインが必要です',
  404: '商品が見つかりません',
  409: 'この商品はすでにカートに入っています',
}

/** エラーからHTTPステータスを取り出す。通信エラーなどステータスが無いときは undefined */
export function getErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const status = (error as { statusCode?: unknown }).statusCode
  return typeof status === 'number' ? status : undefined
}

/** APIが返したJSONの error を取り出す。無ければ undefined */
export function getApiMessage(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const data = (error as { data?: unknown }).data
  if (typeof data !== 'object' || data === null) return undefined
  const message = (data as { error?: unknown }).error
  return typeof message === 'string' && message !== '' ? message : undefined
}

/**
 * カートAPIのエラーを、画面(トースト)に出す文言にする。
 * 400・401・404・409 はAPIの文言をそのまま使い(自分の商品・購入済みなどを区別できるため)、
 * それ以外(500や通信エラー)は中身を見せずに共通の文言にする。
 */
export function cartErrorMessage(error: unknown): string {
  const status = getErrorStatus(error)
  if (status === undefined) return CART_GENERIC_ERROR

  const fallback = FALLBACK_MESSAGES[status]
  if (fallback === undefined) return CART_GENERIC_ERROR

  return getApiMessage(error) ?? fallback
}

/** カートの合計金額(BC)。価格が未設定(null)の商品は 0 として数える */
export function calcSubtotal(items: Pick<CartItem, 'price'>[]): number {
  return items.reduce((sum, item) => sum + (item.price ?? 0), 0)
}
