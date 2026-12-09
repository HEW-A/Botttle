import type { CartItem } from '../../types/cart'
import { calcSubtotal, getErrorStatus } from '../utils/cart'

// カートに入れたチャットボットを、カートAPI(GET/POST/DELETE /api/cart)と同期して保持するstore
// チャットボットは利用権の購入のため、同じ商品は1点までとする(数量の概念を持たない)
// エラーは画面に出さずに呼び出し元へ投げる(トーストを出すかどうかは各画面で決める)
export const useCartStore = defineStore('cart', () => {
  // SSR中は await の後に Nuxt のコンテキストが失われることがあるため、store を作った時点で取っておき、
  // API呼び出し・ログイン画面への移動は runWithContext の中で行う
  const nuxtApp = useNuxtApp()
  const authStore = useAuthStore()

  const items = ref<CartItem[]>([])
  /** GET /api/cart の取得中かどうか */
  const loading = ref(false)
  /** 一度でも取得できたか(取得前の0件と、本当に0件の場合を区別するため) */
  const loaded = ref(false)
  /** 追加・削除の送信中の chatbot_id(連打防止とボタンの読み込み表示に使う) */
  const pendingIds = ref<string[]>([])

  const count = computed(() => items.value.length)
  const subtotal = computed(() => calcSubtotal(items.value))

  // 取得の結果を反映してよいかを判定するための番号。
  // 取得を始めるたび・reset のたびに進め、古い取得(ログアウト前に始めたものなど)の結果で上書きしないようにする
  let fetchSeq = 0

  function has(id: string) {
    return items.value.some((item) => item.chatbot_id === id)
  }

  function isPending(id: string) {
    return pendingIds.value.includes(id)
  }

  // SSR中はブラウザのCookieが自動送信されないため、受信したリクエストのCookieヘッダーを明示的に転送する
  // (クライアントでは useRequestHeaders は空を返し、credentials: 'include' でCookieが送られる)
  function request<T>(path: string, options: { method?: 'GET' | 'POST' | 'DELETE'; body?: Record<string, unknown> } = {}) {
    return nuxtApp.runWithContext(() =>
      $fetch<T>(path, {
        baseURL: useRuntimeConfig().public.apiBase,
        credentials: 'include',
        headers: useRequestHeaders(['cookie']),
        ...options,
      }),
    )
  }

  // 401(ログインの期限切れなど)のときは、ログイン状態とカートを消してログイン画面へ移す
  function handleUnauthorized(error: unknown) {
    if (getErrorStatus(error) !== 401) return
    authStore.user = null
    reset()
    nuxtApp.runWithContext(() => navigateTo('/login'))
  }

  function markPending(id: string) {
    pendingIds.value = [...pendingIds.value, id]
  }

  function unmarkPending(id: string) {
    pendingIds.value = pendingIds.value.filter((pendingId) => pendingId !== id)
  }

  /** カートの中身を取得する。GET /api/cart */
  async function fetch() {
    const seq = ++fetchSeq
    loading.value = true
    try {
      const result = await request<CartItem[]>('/api/cart')
      if (seq !== fetchSeq) return
      items.value = result
      loaded.value = true
    } catch (error) {
      if (seq !== fetchSeq) return
      handleUnauthorized(error)
      throw error
    } finally {
      if (seq === fetchSeq) loading.value = false
    }
  }

  /**
   * カートに追加する。POST /api/cart
   * POST は chatbot_id しか返さないため、成功したら取り直して表示用の項目をそろえる。
   * 追加はできたのに取り直しだけ失敗したときは、追加自体は成功しているのでエラーにしない
   * (次に取得したときに表示がそろう。401 は fetch の中で処理される)。
   * 409(すでに入っている)のときも、画面とサーバーの内容がずれているので取り直してからエラーを投げる。
   * 同じ商品を送信中のときは何もしない。
   */
  async function add(chatbotId: string) {
    if (isPending(chatbotId)) return
    // 取り直しが終わるまで送信中にしておき、ボタンが「カートに入れる」に一瞬戻らないようにする
    markPending(chatbotId)
    try {
      try {
        await request('/api/cart', { method: 'POST', body: { chatbot_id: chatbotId } })
      } catch (error) {
        if (getErrorStatus(error) === 409) {
          await fetch().catch(() => {})
        }
        handleUnauthorized(error)
        throw error
      }
      await fetch().catch(() => {})
    } finally {
      unmarkPending(chatbotId)
    }
  }

  /**
   * カートから削除する。DELETE /api/cart/<chatbot_id>
   * 404(すでにカートに無い)は、別のタブで消した場合などなので、成功として扱う。
   * 同じ商品を送信中のときは何もしない。
   */
  async function remove(chatbotId: string) {
    if (isPending(chatbotId)) return
    markPending(chatbotId)
    try {
      await request(`/api/cart/${encodeURIComponent(chatbotId)}`, { method: 'DELETE' })
    } catch (error) {
      if (getErrorStatus(error) !== 404) {
        handleUnauthorized(error)
        throw error
      }
    } finally {
      unmarkPending(chatbotId)
    }
    items.value = items.value.filter((item) => item.chatbot_id !== chatbotId)
  }

  /** カートを空にする。DELETE /api/cart */
  async function clear() {
    try {
      await request('/api/cart', { method: 'DELETE' })
    } catch (error) {
      handleUnauthorized(error)
      throw error
    }
    items.value = []
  }

  /** APIは呼ばずにストアだけを空にする(ログアウト時など) */
  function reset() {
    fetchSeq++
    items.value = []
    loading.value = false
    loaded.value = false
    pendingIds.value = []
  }

  return { items, loading, loaded, pendingIds, count, subtotal, has, isPending, fetch, add, remove, clear, reset }
})
