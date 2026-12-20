import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive } from 'vue'

// Nuxt の自動インポートはグローバルに用意し、その後で composable を動的 import する
const fetchMock = vi.fn()
const navigateToMock = vi.fn()
const authStore = reactive({ user: null as { user_id: string } | null })

vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: 'http://api.test' } }))
vi.stubGlobal('useRequestHeaders', () => ({}))
vi.stubGlobal('navigateTo', navigateToMock)
vi.stubGlobal('useAuthStore', () => authStore)
vi.stubGlobal('useNuxtApp', () => ({ runWithContext: <T>(fn: () => T) => fn() }))

const { useBotChat } = await import('../../app/composables/useBotChat')

const BOT = '11111111-1111-1111-1111-111111111111'

beforeEach(() => {
  authStore.user = { user_id: 'buyer' }
  fetchMock.mockReset()
  navigateToMock.mockReset()
})

describe('useBotChat', () => {
  it('ボット情報を取得する', async () => {
    fetchMock.mockResolvedValueOnce({ chatbot_id: BOT, bot_name: 'ボット', thumbnail_url: null, is_creator: false })
    const info = await useBotChat().fetchChatInfo(BOT)

    expect(info.bot_name).toBe('ボット')
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/bots/${BOT}/chat-info`,
      expect.objectContaining({ baseURL: 'http://api.test', credentials: 'include' }),
    )
  })

  it('会話一覧とメッセージは、中の配列だけを返す', async () => {
    fetchMock.mockResolvedValueOnce({ conversations: [{ conversation_id: 'c1', created_at: '', title: '防水？' }] })
    fetchMock.mockResolvedValueOnce({ conversation_id: 'c1', messages: [{ message_id: 'm1' }] })
    const chat = useBotChat()

    expect(await chat.fetchConversations(BOT)).toEqual([{ conversation_id: 'c1', created_at: '', title: '防水？' }])
    expect(await chat.fetchMessages(BOT, 'c1')).toEqual([{ message_id: 'm1' }])
    expect(fetchMock.mock.calls[0][0]).toBe(`/api/bots/${BOT}/conversations`)
    expect(fetchMock.mock.calls[1][0]).toBe(`/api/bots/${BOT}/conversations/c1/messages`)
  })

  it('質問は、会話のIDがあるときだけ conversation_id を付けて送る', async () => {
    fetchMock.mockResolvedValue({ answer: 'はい', sources: [], conversation_id: 'c1', incomplete: false })
    const chat = useBotChat()

    await chat.ask(BOT, '防水？')
    await chat.ask(BOT, 'いくら？', 'c1')

    expect(fetchMock.mock.calls[0]).toEqual([
      `/api/bots/${BOT}/ask`,
      expect.objectContaining({ method: 'POST', body: { question: '防水？' } }),
    ])
    expect(fetchMock.mock.calls[1][1].body).toEqual({ question: 'いくら？', conversation_id: 'c1' })
  })

  it('401 のときはログイン状態を消してログイン画面へ移し、エラーを投げる', async () => {
    const error = Object.assign(new Error('unauthorized'), { statusCode: 401 })
    fetchMock.mockRejectedValueOnce(error)

    await expect(useBotChat().fetchChatInfo(BOT)).rejects.toBe(error)
    expect(authStore.user).toBeNull()
    expect(navigateToMock).toHaveBeenCalledWith('/login')
  })

  it('401 以外のエラーは、そのまま投げるだけ', async () => {
    const error = Object.assign(new Error('forbidden'), { statusCode: 403 })
    fetchMock.mockRejectedValueOnce(error)

    await expect(useBotChat().fetchChatInfo(BOT)).rejects.toBe(error)
    expect(authStore.user).not.toBeNull()
    expect(navigateToMock).not.toHaveBeenCalled()
  })
})
