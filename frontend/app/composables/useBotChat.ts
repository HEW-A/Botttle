import type {
  AskRequest,
  AskResponse,
  ChatInfo,
  ConversationSummary,
  ConversationsResponse,
  MessagesResponse,
} from '../../types/chat'
import { getErrorStatus } from '../utils/cart'

/**
 * RAG チャットAPI(/api/bots/<chatbot_id>/...)を呼ぶ関数をまとめる。
 * 会話の状態(メッセージ一覧・送信中か など)は持たず、画面側で持つ。
 * エラーは画面に出さずに呼び出し元へ投げる(文言は utils/chat.ts の chatErrorMessage で作る)。
 * ただし 401(ログインの期限切れなど)のときは、ログイン状態を消してログイン画面へ移す。
 */
export function useBotChat() {
  // await の後は Nuxt のコンテキストが失われることがあるため、setup の時点で取っておく
  const nuxtApp = useNuxtApp()
  const authStore = useAuthStore()
  const config = useRuntimeConfig()
  // SSR で呼ばれたときも、ブラウザのログインのCookieをAPIへ渡す
  const headers = useRequestHeaders(['cookie'])

  function handleUnauthorized(error: unknown) {
    if (getErrorStatus(error) !== 401) return
    authStore.user = null
    nuxtApp.runWithContext(() => navigateTo('/login'))
  }

  async function request<T>(path: string, options: { method?: 'GET' | 'POST'; body?: AskRequest } = {}) {
    try {
      return await $fetch<T>(path, {
        baseURL: config.public.apiBase,
        credentials: 'include',
        headers,
        ...options,
      })
    } catch (error) {
      handleUnauthorized(error)
      throw error
    }
  }

  const botPath = (chatbotId: string) => `/api/bots/${encodeURIComponent(chatbotId)}`

  /** チャット画面の上部に出すボットの情報。GET /api/bots/<chatbot_id>/chat-info */
  function fetchChatInfo(chatbotId: string) {
    return request<ChatInfo>(`${botPath(chatbotId)}/chat-info`)
  }

  /** 自分とこのボットの会話一覧(新しい順)。GET /api/bots/<chatbot_id>/conversations */
  async function fetchConversations(chatbotId: string): Promise<ConversationSummary[]> {
    const result = await request<ConversationsResponse>(`${botPath(chatbotId)}/conversations`)
    return result.conversations
  }

  /** 会話のメッセージ(古い順)。GET /api/bots/<chatbot_id>/conversations/<conversation_id>/messages */
  async function fetchMessages(chatbotId: string, conversationId: string) {
    const result = await request<MessagesResponse>(
      `${botPath(chatbotId)}/conversations/${encodeURIComponent(conversationId)}/messages`,
    )
    return result.messages
  }

  /**
   * 質問を送って回答を受け取る。POST /api/bots/<chatbot_id>/ask
   * conversationId を省略すると新しい会話になり、返ってきた conversation_id で次から続きを話せる。
   */
  function ask(chatbotId: string, question: string, conversationId?: string | null) {
    const body: AskRequest = conversationId ? { question, conversation_id: conversationId } : { question }
    return request<AskResponse>(`${botPath(chatbotId)}/ask`, { method: 'POST', body })
  }

  return { fetchChatInfo, fetchConversations, fetchMessages, ask }
}
