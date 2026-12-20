import type { ApiChatMessage, AskResponse, ChatMessage, ChatSource } from '../../types/chat'
import { getApiMessage, getErrorStatus } from './cart'

// チャット画面で使う、APIの値を画面向けにする処理をまとめる

/** 質問の最大文字数(backend/rag/config.py の MAX_QUESTION_CHARS と同じ) */
export const MAX_QUESTION_CHARS = 1000

/** 通信エラーやサーバーエラーなど、利用者に原因を伝えられないときの文言 */
export const CHAT_GENERIC_ERROR = 'チャットの読み込みや送信に失敗しました。時間をおいて再度お試しください'

/** 会話一覧で、タイトル(最初の質問)が無い会話に出す名前 */
export const UNTITLED_CONVERSATION = '無題の会話'

// APIがエラー文言を返さなかったときに使う、ステータスごとの文言
const FALLBACK_MESSAGES: Record<number, string> = {
  400: '入力内容を確認してください',
  401: 'ログインが必要です',
  403: '購入したチャットボットだけ利用できます',
  404: 'チャットボットまたは会話が見つかりません',
  503: '回答を生成できませんでした。時間をおいてもう一度お試しください',
}

/**
 * チャットAPIのエラーを、画面(トースト)に出す文言にする。
 * 400・401・403・404・503 はAPIの文言をそのまま使い(質問が長すぎる・会話が無い などを区別できるため)、
 * それ以外(500や通信エラー)は中身を見せずに共通の文言にする。
 */
export function chatErrorMessage(error: unknown): string {
  const status = getErrorStatus(error)
  if (status === undefined) return CHAT_GENERIC_ERROR

  const fallback = FALLBACK_MESSAGES[status]
  if (fallback === undefined) return CHAT_GENERIC_ERROR

  return getApiMessage(error) ?? fallback
}

/** チャット画面を開けないときの理由(ボット情報の取得に失敗したとき、画面を切り替えるのに使う) */
export type ChatUnavailableReason = 'unauthorized' | 'not-found' | 'forbidden' | 'error'

/**
 * GET /api/bots/<chatbot_id>/chat-info のエラーから、画面を開けない理由を決める。
 * IDの形式が正しくない(400)ときも、利用者から見れば「見つからない」と同じなので not-found にする。
 */
export function chatUnavailableReason(error: unknown): ChatUnavailableReason {
  switch (getErrorStatus(error)) {
    case 401:
      return 'unauthorized'
    case 400:
    case 404:
      return 'not-found'
    case 403:
      return 'forbidden'
    default:
      return 'error'
  }
}

/** 保存済みのメッセージを、画面に出すメッセージにする(role の ai を bot にそろえる) */
export function toChatMessage(message: ApiChatMessage): ChatMessage {
  return {
    id: message.message_id,
    sender: message.role === 'user' ? 'user' : 'bot',
    text: message.content,
  }
}

/** 送った質問への回答を、画面に出すメッセージにする。id は画面の中で重ならなければよい */
export function answerToChatMessage(id: string, response: AskResponse): ChatMessage {
  return {
    id,
    sender: 'bot',
    text: response.answer,
    sources: response.sources,
    incomplete: response.incomplete,
  }
}

/** 出典の表示名。「manual.pdf（3ページ）」の形にする。ページが分からなければファイル名だけ */
export function formatSourceLabel(source: Pick<ChatSource, 'file_name' | 'page'>): string {
  return source.page === null ? source.file_name : `${source.file_name}（${source.page}ページ）`
}

/** 会話一覧に出すタイトル。タイトルが無ければ「無題の会話」 */
export function conversationTitle(title: string | null | undefined): string {
  const trimmed = title?.trim()
  return trimmed ? trimmed : UNTITLED_CONVERSATION
}

/** 会話一覧のタイトルの最大文字数(backend/rag/config.py の CONVERSATION_TITLE_CHARS と同じ) */
export const CONVERSATION_TITLE_CHARS = 50

/**
 * 最初の質問から、会話一覧のタイトルを作る(バックエンドの history._title と同じ作り方)。
 * 新しい会話を一覧に足すときに、一覧を読み直さずに済ませるため。
 * 改行や連続した空白は1つの空白にまとめ、長ければ切り詰めて「…」を付ける。
 */
export function toConversationTitle(question: string): string {
  const text = question.split(/\s+/).filter(Boolean).join(' ')
  // 絵文字などを途中で切らないように、文字単位で数える
  const chars = Array.from(text)
  return chars.length <= CONVERSATION_TITLE_CHARS ? text : `${chars.slice(0, CONVERSATION_TITLE_CHARS).join('')}…`
}

/**
 * 会話一覧に出す日時(日本時間)。今年なら「12/20 16:52」、それより前なら「2025/12/20」。
 * 日時として読めなければ空文字。
 */
export function formatConversationDate(value: string, now: Date = new Date()): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const parts = (d: Date) => {
    const list = new Intl.DateTimeFormat('ja-JP', {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'Asia/Tokyo',
    }).formatToParts(d)
    const get = (type: Intl.DateTimeFormatPartTypes) => list.find((part) => part.type === type)?.value ?? ''
    return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') }
  }

  const p = parts(date)
  if (p.year !== parts(now).year) return `${p.year}/${p.month}/${p.day}`
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`
}

/**
 * 送信する質問を整える。前後の空白を除き、空なら null。
 * 長すぎる質問もそのまま返す(文字数の上限は入力欄で知らせ、最終的な判定はAPIに任せる)。
 */
export function normalizeQuestion(text: string): string | null {
  const trimmed = text.trim()
  return trimmed === '' ? null : trimmed
}
