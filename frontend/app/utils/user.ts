/**
 * BotArena の勝率を「62.5」の形(小数1桁、% は付けない)にする。
 * まだ1度も対戦していなければ null。
 */
export function formatWinRate(wins: number, losses: number): string | null {
  const total = wins + losses
  if (total === 0) return null
  return ((wins / total) * 100).toFixed(1)
}

/** 「2026年12月から利用」の形にする(日本時間) */
export function formatMemberSince(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('ja-JP', {
    year: 'numeric',
    month: 'numeric',
    timeZone: 'Asia/Tokyo',
  }).formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  return `${year}年${month}月から利用`
}

/** アイコンの画像が無いときに出す、ユーザー名の頭文字 */
export function toUserInitial(username: string | null | undefined): string {
  return (username || '?').trim().charAt(0).toUpperCase() || '?'
}
