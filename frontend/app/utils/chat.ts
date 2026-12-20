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

/**
 * 送信する質問を整える。前後の空白を除き、空なら null。
 * 長すぎる質問もそのまま返す(文字数の上限は入力欄で知らせ、最終的な判定はAPIに任せる)。
 */
export function normalizeQuestion(text: string): string | null {
  const trimmed = text.trim()
  return trimmed === '' ? null : trimmed
}
