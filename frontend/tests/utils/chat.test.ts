import { describe, expect, it } from 'vitest'
import {
  answerToChatMessage,
  CHAT_GENERIC_ERROR,
  chatErrorMessage,
  chatUnavailableReason,
  CONVERSATION_TITLE_CHARS,
  conversationTitle,
  formatConversationDate,
  formatSourceLabel,
  toConversationTitle,
  normalizeQuestion,
  toChatMessage,
  UNTITLED_CONVERSATION,
} from '../../app/utils/chat'

// $fetch(ofetch)が投げるエラーの形をまねる
function fetchError(statusCode: number, error?: string) {
  return { statusCode, data: error === undefined ? undefined : { error } }
}

describe('chatErrorMessage', () => {
  it('400・401・403・404・503 はAPIの文言をそのまま使う', () => {
    expect(chatErrorMessage(fetchError(400, '質問は1000文字以内で入力してください'))).toBe('質問は1000文字以内で入力してください')
    expect(chatErrorMessage(fetchError(403, '購入したチャットボットだけ利用できます'))).toBe('購入したチャットボットだけ利用できます')
    expect(chatErrorMessage(fetchError(404, '会話が見つかりません'))).toBe('会話が見つかりません')
    expect(chatErrorMessage(fetchError(503, '回答を生成できませんでした'))).toBe('回答を生成できませんでした')
  })

  it('APIの文言が無ければ、ステータスごとの文言にする', () => {
    expect(chatErrorMessage(fetchError(401))).toBe('ログインが必要です')
    expect(chatErrorMessage(fetchError(503))).toBe('回答を生成できませんでした。時間をおいてもう一度お試しください')
  })

  it('500 や通信エラーは、中身を見せずに共通の文言にする', () => {
    expect(chatErrorMessage(fetchError(500, 'Internal Server Error'))).toBe(CHAT_GENERIC_ERROR)
    expect(chatErrorMessage(new TypeError('Failed to fetch'))).toBe(CHAT_GENERIC_ERROR)
    expect(chatErrorMessage(null)).toBe(CHAT_GENERIC_ERROR)
  })
})

describe('chatUnavailableReason', () => {
  it('ステータスごとに画面を開けない理由を返す', () => {
    expect(chatUnavailableReason(fetchError(401))).toBe('unauthorized')
    expect(chatUnavailableReason(fetchError(403))).toBe('forbidden')
    expect(chatUnavailableReason(fetchError(404))).toBe('not-found')
  })

  it('IDの形式が正しくない(400)ときも、見つからない扱いにする', () => {
    expect(chatUnavailableReason(fetchError(400))).toBe('not-found')
  })

  it('それ以外は error', () => {
    expect(chatUnavailableReason(fetchError(500))).toBe('error')
    expect(chatUnavailableReason(new TypeError('Failed to fetch'))).toBe('error')
  })
})

describe('toChatMessage', () => {
  it('質問は user、回答(ai)は bot の吹き出しにする', () => {
    const base = { created_at: '2026-12-20T00:00:00+00:00' }
    expect(toChatMessage({ ...base, message_id: 'm1', role: 'user', content: '防水？' })).toEqual({
      id: 'm1',
      sender: 'user',
      text: '防水？',
    })
    expect(toChatMessage({ ...base, message_id: 'm2', role: 'ai', content: 'はい' })).toEqual({
      id: 'm2',
      sender: 'bot',
      text: 'はい',
    })
  })
})

describe('answerToChatMessage', () => {
  it('回答に出典と途中で切れたかを付ける', () => {
    const sources = [{ file_name: 'manual.pdf', page: 3, similarity: 0.9 }]
    expect(answerToChatMessage('a1', { answer: 'はい', sources, conversation_id: 'c1', incomplete: true })).toEqual({
      id: 'a1',
      sender: 'bot',
      text: 'はい',
      sources,
      incomplete: true,
    })
  })
})

describe('formatSourceLabel', () => {
  it('ページがあれば「ファイル名（nページ）」にする', () => {
    expect(formatSourceLabel({ file_name: 'manual.pdf', page: 3 })).toBe('manual.pdf（3ページ）')
  })

  it('ページが分からなければファイル名だけ', () => {
    expect(formatSourceLabel({ file_name: 'manual.pdf', page: null })).toBe('manual.pdf')
  })
})

describe('conversationTitle', () => {
  it('タイトルがあればそのまま返す', () => {
    expect(conversationTitle('この製品は防水？')).toBe('この製品は防水？')
  })

  it('タイトルが無ければ「無題の会話」', () => {
    expect(conversationTitle(null)).toBe(UNTITLED_CONVERSATION)
    expect(conversationTitle('   ')).toBe(UNTITLED_CONVERSATION)
  })
})

describe('toConversationTitle', () => {
  it('短い質問はそのままタイトルにする', () => {
    expect(toConversationTitle('この製品は防水？')).toBe('この製品は防水？')
  })

  it('改行や連続した空白は、空白1つにまとめる', () => {
    expect(toConversationTitle('  防水？\n\n  それと   価格は？ ')).toBe('防水？ それと 価格は？')
  })

  it('長ければ切り詰めて「…」を付ける(ちょうど上限の長さなら切らない)', () => {
    expect(toConversationTitle('あ'.repeat(CONVERSATION_TITLE_CHARS))).toBe('あ'.repeat(CONVERSATION_TITLE_CHARS))
    expect(toConversationTitle('あ'.repeat(60))).toBe(`${'あ'.repeat(CONVERSATION_TITLE_CHARS)}…`)
  })

  it('絵文字を途中で切らない', () => {
    const title = toConversationTitle('😀'.repeat(60))
    expect(Array.from(title)).toHaveLength(CONVERSATION_TITLE_CHARS + 1)
    expect(title.endsWith('😀…')).toBe(true)
  })
})

describe('formatConversationDate', () => {
  const now = new Date('2026-12-20T07:00:00+00:00')

  it('今年の会話は「月/日 時:分」(日本時間)', () => {
    expect(formatConversationDate('2026-12-20T07:52:00+00:00', now)).toBe('12/20 16:52')
    expect(formatConversationDate('2026-03-01T00:05:00+00:00', now)).toBe('3/1 09:05')
  })

  it('UTC では前の日でも、日本時間で日付が変わっていれば次の日にする', () => {
    expect(formatConversationDate('2026-12-19T15:30:00+00:00', now)).toBe('12/20 00:30')
  })

  it('去年より前の会話は「年/月/日」', () => {
    expect(formatConversationDate('2025-12-20T07:00:00+00:00', now)).toBe('2025/12/20')
  })

  it('日時として読めなければ空文字', () => {
    expect(formatConversationDate('not-a-date', now)).toBe('')
  })
})

describe('normalizeQuestion', () => {
  it('前後の空白を除く', () => {
    expect(normalizeQuestion('  防水？\n')).toBe('防水？')
  })

  it('空なら null', () => {
    expect(normalizeQuestion('')).toBeNull()
    expect(normalizeQuestion(' \n ')).toBeNull()
  })
})
