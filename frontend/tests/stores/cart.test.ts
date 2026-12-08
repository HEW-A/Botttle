import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createPinia, defineStore, setActivePinia } from 'pinia'
import type { CartItem } from '../../types/cart'

// Nuxt の自動インポート(defineStore, $fetch など)は、テストではグローバルに用意する。
// store のファイルは読み込んだ時点で defineStore を呼ぶため、モックを用意してから動的 import する。
const fetchMock = vi.fn()
const navigateToMock = vi.fn()
const authStore = { user: { user_id: 'buyer' } as { user_id: string } | null }

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('defineStore', defineStore)
vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: 'http://api.test' } }))
vi.stubGlobal('useRequestHeaders', () => ({}))
vi.stubGlobal('navigateTo', navigateToMock)
vi.stubGlobal('useAuthStore', () => authStore)
vi.stubGlobal('useNuxtApp', () => ({ runWithContext: <T>(fn: () => T) => fn() }))

const { useCartStore } = await import('../../app/stores/cart')

const ITEM_A = cartItem('00000000-0000-0000-0000-00000000000a', 3000)
const ITEM_B = cartItem('00000000-0000-0000-0000-00000000000b', null)

function cartItem(chatbotId: string, price: number | null): CartItem {
  return {
    chatbot_id: chatbotId,
    bot_name: `bot-${chatbotId.slice(-1)}`,
    price,
    description: null,
    thumbnail_url: null,
    username: 'seller',
    category_name: null,
    added_at: '2026-12-08T00:00:00+00:00',
  }
}

// $fetch(ofetch)が投げるエラーと同じ形(statusCode と data)を作る
function fetchError(statusCode: number, message = 'error') {
  return Object.assign(new Error(message), { statusCode, data: { error: message } })
}

// 解決のタイミングをテスト側で決められる Promise
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

beforeEach(() => {
  setActivePinia(createPinia())
  fetchMock.mockReset()
  navigateToMock.mockReset()
  authStore.user = { user_id: 'buyer' }
})

describe('fetch', () => {
  it('GET /api/cart の結果で items を置き換える', async () => {
    fetchMock.mockResolvedValueOnce([ITEM_A, ITEM_B])
    const cart = useCartStore()

    expect(cart.loaded).toBe(false)
    const pending = cart.fetch()
    expect(cart.loading).toBe(true)
    await pending

    expect(fetchMock).toHaveBeenCalledWith('/api/cart', expect.objectContaining({
      baseURL: 'http://api.test',
      credentials: 'include',
    }))
    expect(cart.items).toEqual([ITEM_A, ITEM_B])
    expect(cart.count).toBe(2)
    expect(cart.subtotal).toBe(3000)
    expect(cart.loaded).toBe(true)
    expect(cart.loading).toBe(false)
  })

  it('失敗したときはエラーを投げ、items は変えない', async () => {
    fetchMock.mockRejectedValueOnce(fetchError(500))
    const cart = useCartStore()

    await expect(cart.fetch()).rejects.toMatchObject({ statusCode: 500 })
    expect(cart.items).toEqual([])
    expect(cart.loaded).toBe(false)
    expect(cart.loading).toBe(false)
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('401 のときはログイン状態とカートを消してログイン画面へ移す', async () => {
    fetchMock.mockResolvedValueOnce([ITEM_A])
    const cart = useCartStore()
    await cart.fetch()

    fetchMock.mockRejectedValueOnce(fetchError(401))
    await expect(cart.fetch()).rejects.toMatchObject({ statusCode: 401 })

    expect(authStore.user).toBeNull()
    expect(cart.items).toEqual([])
    expect(navigateToMock).toHaveBeenCalledTimes(1)
    expect(navigateToMock).toHaveBeenCalledWith('/login')
  })

  it('reset の後に古い取得が終わっても、結果を反映しない', async () => {
    const response = deferred<CartItem[]>()
    fetchMock.mockReturnValueOnce(response.promise)
    const cart = useCartStore()

    const pending = cart.fetch()
    cart.reset()
    response.resolve([ITEM_A])
    await pending

    expect(cart.items).toEqual([])
    expect(cart.loaded).toBe(false)
  })

  it('取得が重なったときは、最後に始めた取得の結果を使う', async () => {
    const first = deferred<CartItem[]>()
    const second = deferred<CartItem[]>()
    fetchMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const cart = useCartStore()

    const firstPending = cart.fetch()
    const secondPending = cart.fetch()
    second.resolve([ITEM_B])
    await secondPending
    first.resolve([ITEM_A])
    await firstPending

    expect(cart.items).toEqual([ITEM_B])
  })
})

describe('add', () => {
  it('POST /api/cart の後に取り直す', async () => {
    fetchMock.mockResolvedValueOnce({ chatbot_id: ITEM_A.chatbot_id }).mockResolvedValueOnce([ITEM_A])
    const cart = useCartStore()

    await cart.add(ITEM_A.chatbot_id)

    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/cart', expect.objectContaining({
      method: 'POST',
      body: { chatbot_id: ITEM_A.chatbot_id },
    }))
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/cart', expect.not.objectContaining({ method: expect.anything() }))
    expect(cart.has(ITEM_A.chatbot_id)).toBe(true)
    expect(cart.isPending(ITEM_A.chatbot_id)).toBe(false)
  })

  it('取り直しが終わるまで送信中のままにする', async () => {
    const refetch = deferred<CartItem[]>()
    fetchMock.mockResolvedValueOnce({ chatbot_id: ITEM_A.chatbot_id }).mockReturnValueOnce(refetch.promise)
    const cart = useCartStore()

    const pending = cart.add(ITEM_A.chatbot_id)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(cart.isPending(ITEM_A.chatbot_id)).toBe(true)

    refetch.resolve([ITEM_A])
    await pending
    expect(cart.isPending(ITEM_A.chatbot_id)).toBe(false)
  })

  it('送信中の商品をもう一度追加しても、APIを呼ばない', async () => {
    const post = deferred<unknown>()
    fetchMock.mockReturnValueOnce(post.promise).mockResolvedValueOnce([ITEM_A])
    const cart = useCartStore()

    const first = cart.add(ITEM_A.chatbot_id)
    await cart.add(ITEM_A.chatbot_id)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    post.resolve({ chatbot_id: ITEM_A.chatbot_id })
    await first
  })

  it('追加できた後の取り直しだけ失敗したときは、エラーにしない', async () => {
    fetchMock.mockResolvedValueOnce({ chatbot_id: ITEM_A.chatbot_id }).mockRejectedValueOnce(fetchError(500))
    const cart = useCartStore()

    await expect(cart.add(ITEM_A.chatbot_id)).resolves.toBeUndefined()
    expect(cart.isPending(ITEM_A.chatbot_id)).toBe(false)
  })

  it('400 はエラーを投げ、取り直さない', async () => {
    fetchMock.mockRejectedValueOnce(fetchError(400, '自分の商品はカートに入れられません'))
    const cart = useCartStore()

    await expect(cart.add(ITEM_A.chatbot_id)).rejects.toMatchObject({ statusCode: 400 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(cart.isPending(ITEM_A.chatbot_id)).toBe(false)
  })

  it('409 は取り直してからエラーを投げる', async () => {
    fetchMock.mockRejectedValueOnce(fetchError(409)).mockResolvedValueOnce([ITEM_A])
    const cart = useCartStore()

    await expect(cart.add(ITEM_A.chatbot_id)).rejects.toMatchObject({ statusCode: 409 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(cart.has(ITEM_A.chatbot_id)).toBe(true)
  })

  it('401 はログイン画面へ移し、エラーを投げる', async () => {
    fetchMock.mockRejectedValueOnce(fetchError(401))
    const cart = useCartStore()

    await expect(cart.add(ITEM_A.chatbot_id)).rejects.toMatchObject({ statusCode: 401 })
    expect(authStore.user).toBeNull()
    expect(navigateToMock).toHaveBeenCalledTimes(1)
  })
})

describe('remove', () => {
  async function storeWithItems() {
    fetchMock.mockResolvedValueOnce([ITEM_A, ITEM_B])
    const cart = useCartStore()
    await cart.fetch()
    fetchMock.mockReset()
    return cart
  }

  it('DELETE /api/cart/<id> の後に items から除く', async () => {
    const cart = await storeWithItems()
    fetchMock.mockResolvedValueOnce({ chatbot_id: ITEM_A.chatbot_id })

    await cart.remove(ITEM_A.chatbot_id)

    expect(fetchMock).toHaveBeenCalledWith(`/api/cart/${ITEM_A.chatbot_id}`, expect.objectContaining({ method: 'DELETE' }))
    expect(cart.items).toEqual([ITEM_B])
  })

  it('404(すでにカートに無い)は成功として扱い、items から除く', async () => {
    const cart = await storeWithItems()
    fetchMock.mockRejectedValueOnce(fetchError(404))

    await expect(cart.remove(ITEM_A.chatbot_id)).resolves.toBeUndefined()
    expect(cart.items).toEqual([ITEM_B])
  })

  it('それ以外のエラーは投げ、items を変えない', async () => {
    const cart = await storeWithItems()
    fetchMock.mockRejectedValueOnce(fetchError(500))

    await expect(cart.remove(ITEM_A.chatbot_id)).rejects.toMatchObject({ statusCode: 500 })
    expect(cart.items).toEqual([ITEM_A, ITEM_B])
    expect(cart.isPending(ITEM_A.chatbot_id)).toBe(false)
  })

  it('401 はログイン画面へ移し、エラーを投げる', async () => {
    const cart = await storeWithItems()
    fetchMock.mockRejectedValueOnce(fetchError(401))

    await expect(cart.remove(ITEM_A.chatbot_id)).rejects.toMatchObject({ statusCode: 401 })
    expect(cart.items).toEqual([])
    expect(navigateToMock).toHaveBeenCalledWith('/login')
  })
})

describe('clear', () => {
  it('DELETE /api/cart の後に items を空にする', async () => {
    fetchMock.mockResolvedValueOnce([ITEM_A])
    const cart = useCartStore()
    await cart.fetch()
    fetchMock.mockResolvedValueOnce({ deleted_count: 1 })

    await cart.clear()

    expect(fetchMock).toHaveBeenLastCalledWith('/api/cart', expect.objectContaining({ method: 'DELETE' }))
    expect(cart.items).toEqual([])
  })

  it('失敗したときはエラーを投げ、items を変えない', async () => {
    fetchMock.mockResolvedValueOnce([ITEM_A])
    const cart = useCartStore()
    await cart.fetch()
    fetchMock.mockRejectedValueOnce(fetchError(500))

    await expect(cart.clear()).rejects.toMatchObject({ statusCode: 500 })
    expect(cart.items).toEqual([ITEM_A])
  })
})

describe('reset', () => {
  it('APIを呼ばずにストアを空にする', async () => {
    fetchMock.mockResolvedValueOnce([ITEM_A])
    const cart = useCartStore()
    await cart.fetch()
    fetchMock.mockReset()

    cart.reset()

    expect(fetchMock).not.toHaveBeenCalled()
    expect(cart.items).toEqual([])
    expect(cart.count).toBe(0)
    expect(cart.loaded).toBe(false)
  })
})
