import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, reactive, ref, watch } from 'vue'
import { createPinia, defineStore, setActivePinia } from 'pinia'

// Nuxt の自動インポートはグローバルに用意し、その後で store を動的 import する
const fetchMock = vi.fn()
const navigateToMock = vi.fn()
const authStore = reactive({ user: null as { user_id: string } | null })

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('watch', watch)
vi.stubGlobal('defineStore', defineStore)
vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: 'http://api.test' } }))
vi.stubGlobal('useRequestHeaders', () => ({}))
vi.stubGlobal('navigateTo', navigateToMock)
vi.stubGlobal('useAuthStore', () => authStore)
vi.stubGlobal('useNuxtApp', () => ({ runWithContext: <T>(fn: () => T) => fn() }))

const { useFavoriteStore } = await import('../../app/stores/favorite')

const A = '00000000-0000-0000-0000-00000000000a'
const B = '00000000-0000-0000-0000-00000000000b'

function fetchError(statusCode: number) {
  return Object.assign(new Error('error'), { statusCode })
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}

beforeEach(() => {
  authStore.user = { user_id: 'buyer' }
  setActivePinia(createPinia())
  fetchMock.mockReset()
  navigateToMock.mockReset()
})

async function storeWith(...ids: string[]) {
  fetchMock.mockResolvedValueOnce(ids.map((chatbot_id) => ({ chatbot_id })))
  const favorite = useFavoriteStore()
  await favorite.fetch()
  fetchMock.mockReset()
  return favorite
}

describe('fetch', () => {
  it('GET /api/favorites の結果を保持する', async () => {
    const favorite = await storeWith(A)
    expect(favorite.has(A)).toBe(true)
    expect(favorite.has(B)).toBe(false)
    expect(favorite.items).toEqual([{ chatbot_id: A }])
    expect(favorite.loaded).toBe(true)
  })

  it('失敗したときはエラーを投げ、未取得のままにする', async () => {
    fetchMock.mockRejectedValueOnce(fetchError(500))
    const favorite = useFavoriteStore()
    await expect(favorite.fetch()).rejects.toMatchObject({ statusCode: 500 })
    expect(favorite.loaded).toBe(false)
    expect(favorite.loading).toBe(false)
  })
})

describe('add', () => {
  it('POST /api/favorites で登録する', async () => {
    const favorite = await storeWith()
    fetchMock.mockResolvedValueOnce({ chatbot_id: A })
    await favorite.add(A)
    expect(fetchMock).toHaveBeenCalledWith('/api/favorites', expect.objectContaining({
      method: 'POST',
      body: { chatbot_id: A },
      credentials: 'include',
    }))
    expect(favorite.has(A)).toBe(true)
    expect(favorite.isPending(A)).toBe(false)
  })

  it('409(登録済み)は成功として扱う', async () => {
    const favorite = await storeWith()
    fetchMock.mockRejectedValueOnce(fetchError(409))
    await favorite.add(A)
    expect(favorite.ids).toEqual([A])
  })

  it('それ以外のエラーは投げ、登録済みにしない', async () => {
    const favorite = await storeWith()
    fetchMock.mockRejectedValueOnce(fetchError(404))
    await expect(favorite.add(A)).rejects.toMatchObject({ statusCode: 404 })
    expect(favorite.has(A)).toBe(false)
    expect(favorite.isPending(A)).toBe(false)
  })

  it('送信中の商品をもう一度登録しても、APIを呼ばない', async () => {
    const favorite = await storeWith()
    const post = deferred<unknown>()
    fetchMock.mockReturnValueOnce(post.promise)
    const first = favorite.add(A)
    await favorite.add(A)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    post.resolve({})
    await first
  })

  it('一覧の取得中に登録したときは取り直し、古い一覧で上書きしない', async () => {
    const oldList = deferred<unknown>()
    fetchMock
      .mockReturnValueOnce(oldList.promise)
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce([{ chatbot_id: A }])
    const favorite = useFavoriteStore()
    const oldFetch = favorite.fetch()
    await favorite.add(A)
    oldList.resolve([])
    await oldFetch
    await vi.waitFor(() => expect(favorite.loaded).toBe(true))
    expect(favorite.has(A)).toBe(true)
  })
})

describe('remove', () => {
  it('DELETE /api/favorites/<id> で解除する', async () => {
    const favorite = await storeWith(A, B)
    fetchMock.mockResolvedValueOnce({ chatbot_id: A })
    await favorite.remove(A)
    expect(fetchMock).toHaveBeenCalledWith(`/api/favorites/${A}`, expect.objectContaining({ method: 'DELETE' }))
    expect(favorite.ids).toEqual([B])
    expect(favorite.items).toEqual([{ chatbot_id: B }])
  })

  it('404(解除済み)は成功として扱う', async () => {
    const favorite = await storeWith(A)
    fetchMock.mockRejectedValueOnce(fetchError(404))
    await favorite.remove(A)
    expect(favorite.has(A)).toBe(false)
  })

  it('それ以外のエラーは投げ、登録済みのままにする', async () => {
    const favorite = await storeWith(A)
    fetchMock.mockRejectedValueOnce(fetchError(500))
    await expect(favorite.remove(A)).rejects.toMatchObject({ statusCode: 500 })
    expect(favorite.has(A)).toBe(true)
  })
})

describe('ログイン状態との連動', () => {
  it('401 はお気に入りを空にしてログイン画面へ移す', async () => {
    const favorite = await storeWith(A)
    fetchMock.mockRejectedValueOnce(fetchError(401))
    await expect(favorite.add(B)).rejects.toMatchObject({ statusCode: 401 })
    expect(authStore.user).toBeNull()
    expect(favorite.ids).toEqual([])
    expect(favorite.items).toEqual([])
    expect(navigateToMock).toHaveBeenCalledWith('/login')
  })

  it('送信中にログアウトしたら、結果を反映しない', async () => {
    const favorite = await storeWith(A)
    const post = deferred<unknown>()
    fetchMock.mockReturnValueOnce(post.promise)
    const pending = favorite.add(B)
    authStore.user = null
    expect(favorite.ids).toEqual([])
    post.resolve({})
    await pending
    expect(favorite.ids).toEqual([])
    expect(favorite.loaded).toBe(false)
  })
})
