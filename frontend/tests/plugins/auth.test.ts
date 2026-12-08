import { beforeEach, describe, expect, it, vi } from 'vitest'

// defineNuxtPlugin は渡した関数をそのまま返すモックにし、プラグインの中身を直接呼ぶ
const authStore = { isLoggedIn: false, fetchMe: vi.fn() }
const cartStore = { fetch: vi.fn() }

vi.stubGlobal('defineNuxtPlugin', <T>(plugin: T) => plugin)
vi.stubGlobal('useAuthStore', () => authStore)
vi.stubGlobal('useCartStore', () => cartStore)

const { default: authPlugin } = (await import('../../app/plugins/auth')) as unknown as { default: () => Promise<void> }

beforeEach(() => {
  authStore.isLoggedIn = false
  authStore.fetchMe.mockReset()
  cartStore.fetch.mockReset().mockResolvedValue(undefined)
})

describe('plugins/auth', () => {
  it('ログインしていればカートを取得する', async () => {
    authStore.fetchMe.mockImplementation(async () => {
      authStore.isLoggedIn = true
    })

    await authPlugin()

    expect(authStore.fetchMe).toHaveBeenCalledTimes(1)
    expect(cartStore.fetch).toHaveBeenCalledTimes(1)
  })

  it('ログインしていなければカートを取得しない', async () => {
    authStore.fetchMe.mockResolvedValue(undefined)

    await authPlugin()

    expect(cartStore.fetch).not.toHaveBeenCalled()
  })

  it('カートの取得に失敗しても、エラーにしない(画面の表示を止めない)', async () => {
    authStore.fetchMe.mockImplementation(async () => {
      authStore.isLoggedIn = true
    })
    cartStore.fetch.mockRejectedValueOnce(new Error('cart error'))

    await expect(authPlugin()).resolves.toBeUndefined()
  })
})
