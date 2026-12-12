import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createPinia, defineStore, setActivePinia } from 'pinia'

// Nuxt の自動インポート(defineStore, $fetch など)は、テストではグローバルに用意する。
// store のファイルは読み込んだ時点で defineStore を呼ぶため、モックを用意してから動的 import する。
// カートのstoreは呼び出しだけを確かめたいので、モックにする。
const fetchMock = vi.fn()
const cartStore = { fetch: vi.fn(), reset: vi.fn() }

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('defineStore', defineStore)
vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: 'http://api.test' } }))
vi.stubGlobal('useRequestHeaders', () => ({}))
vi.stubGlobal('useCartStore', () => cartStore)

const { useAuthStore } = await import('../../app/stores/auth')

const USER = { user_id: 'buyer', username: '購入者', email: null }

beforeEach(() => {
  setActivePinia(createPinia())
  fetchMock.mockReset()
  cartStore.fetch.mockReset().mockResolvedValue(undefined)
  cartStore.reset.mockReset()
})

describe('login', () => {
  it('前のカートを空にしてから、ログインしたユーザーのカートを取得する', async () => {
    fetchMock.mockResolvedValueOnce(USER)
    const auth = useAuthStore()

    await auth.login('buyer', 'password')

    expect(auth.user).toEqual(USER)
    expect(cartStore.reset).toHaveBeenCalledTimes(1)
    expect(cartStore.fetch).toHaveBeenCalledTimes(1)
    expect(cartStore.reset.mock.invocationCallOrder[0]).toBeLessThan(cartStore.fetch.mock.invocationCallOrder[0])
  })

  it('カートの取得に失敗しても、ログインはエラーにしない', async () => {
    fetchMock.mockResolvedValueOnce(USER)
    cartStore.fetch.mockRejectedValueOnce(new Error('cart error'))
    const auth = useAuthStore()

    await expect(auth.login('buyer', 'password')).resolves.toBeUndefined()
    expect(auth.isLoggedIn).toBe(true)
  })

  it('ログインに失敗したらカートを取得しない', async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error('unauthorized'), { statusCode: 401 }))
    const auth = useAuthStore()

    await expect(auth.login('buyer', 'wrong')).rejects.toThrow()
    expect(cartStore.fetch).not.toHaveBeenCalled()
    expect(cartStore.reset).toHaveBeenCalledTimes(1)
  })
})

describe('signup', () => {
  it('登録してログイン状態を復元できたらカートを取得する', async () => {
    fetchMock.mockResolvedValueOnce({}).mockResolvedValueOnce(USER)
    const auth = useAuthStore()

    await auth.signup('buyer', '購入者', 'password')

    expect(auth.user).toEqual(USER)
    expect(cartStore.reset).toHaveBeenCalledTimes(1)
    expect(cartStore.fetch).toHaveBeenCalledTimes(1)
  })

  it('ログイン状態を復元できなかったらカートを取得しない', async () => {
    fetchMock.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('me error'))
    const auth = useAuthStore()

    await auth.signup('buyer', '購入者', 'password')

    expect(auth.isLoggedIn).toBe(false)
    expect(cartStore.fetch).not.toHaveBeenCalled()
  })
})

describe('logout', () => {
  it('ログアウトしたらカートのstoreを空にする', async () => {
    fetchMock.mockResolvedValueOnce(USER).mockResolvedValueOnce({})
    const auth = useAuthStore()
    await auth.login('buyer', 'password')

    await auth.logout()

    expect(auth.user).toBeNull()
    // login前とlogout後にそれぞれ空にする
    expect(cartStore.reset).toHaveBeenCalledTimes(2)
  })

  it('ログアウトに失敗したときは、ログイン状態もカートもそのまま', async () => {
    fetchMock.mockResolvedValueOnce(USER).mockRejectedValueOnce(new Error('logout error'))
    const auth = useAuthStore()
    await auth.login('buyer', 'password')

    await expect(auth.logout()).rejects.toThrow()

    expect(auth.user).toEqual(USER)
    // login前の初期化だけで、失敗したlogoutでは追加の初期化をしない
    expect(cartStore.reset).toHaveBeenCalledTimes(1)
  })
})

describe('fetchMe', () => {
  it('セッションを復元できない場合は前のカートを空にする', async () => {
    fetchMock.mockRejectedValueOnce(new Error('not logged in'))
    const auth = useAuthStore()

    await auth.fetchMe()

    expect(auth.user).toBeNull()
    expect(cartStore.reset).toHaveBeenCalledTimes(1)
  })

  it('Cookieのユーザーが変わっていた場合は前のカートを空にする', async () => {
    fetchMock.mockResolvedValueOnce(USER).mockResolvedValueOnce({ ...USER, user_id: 'other' })
    const auth = useAuthStore()
    await auth.fetchMe()
    cartStore.reset.mockClear()

    await auth.fetchMe()

    expect(auth.user?.user_id).toBe('other')
    expect(cartStore.reset).toHaveBeenCalledTimes(1)
  })
})
