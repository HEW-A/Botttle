/** 通信障害やサーバー内部エラーなど、詳細を利用者に見せられない場合の文言 */
export const PURCHASE_GENERIC_ERROR = '購入処理に失敗しました。時間をおいて再度お試しください'

const FALLBACK_MESSAGES: Record<number, string> = {
  400: '購入内容を確認してください',
  401: 'ログインが必要です',
  404: '商品が見つかりません',
  409: '商品の内容が変更されています。カートを確認してください',
}

/** 購入APIが返した利用者向けエラーを取り出し、安全な文言に変換する */
export function purchaseErrorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return PURCHASE_GENERIC_ERROR

  const status = (error as { statusCode?: unknown }).statusCode
  if (typeof status !== 'number') return PURCHASE_GENERIC_ERROR

  const fallback = FALLBACK_MESSAGES[status]
  if (fallback === undefined) return PURCHASE_GENERIC_ERROR

  const data = (error as { data?: unknown }).data
  if (typeof data !== 'object' || data === null) return fallback

  const message = (data as { error?: unknown }).error
  return typeof message === 'string' && message !== '' ? message : fallback
}
