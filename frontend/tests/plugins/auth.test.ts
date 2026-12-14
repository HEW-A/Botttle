import { beforeEach, describe, expect, it, vi } from 'vitest'

// defineNuxtPlugin は渡した関数をそのまま返すモックにし、プラグインの中身を直接呼ぶ
// import.meta.server / client は vitest.config.ts で globalThis.__NUXT_TEST_SERVER__ の判定に書き換えている
const authStore = { isLoggedIn: false, fetchMe: vi.fn() }
const cartStore = { fetch: vi.fn(), loaded: false }
const onNuxtReadyMock = vi.fn()

vi.stubGlobal('defineNuxtPlugin', <T>(plugin: T) => plugin)
vi.stubGlobal('useAuthStore', () => authStore)
vi.stubGlobal('useCartStore', () => cartStore)
vi.stubGlobal('onNuxtReady', onNuxtReadyMock)

const { default: authPlugin } = (await import('../../app/plugins/auth')) as unknown as { default: () => Promise<void> }

function setSide(side: 'server' | 'client') {
  ;(globalThis as unknown as { __NUXT_TEST_SERVER__: boolean }).__NUXT_TEST_SERVER__ = side === 'server'
}

beforeEach(() => {
  setSide('server')
  authStore.isLoggedIn = false
  authStore.fetchMe.mockReset()
  cartStore.fetch.mockReset().mockResolvedValue(undefined)
  cartStore.loaded = false
  onNuxtReadyMock.mockReset()
})

describe('plugins/auth (クライアント)', () => {
  beforeEach(() => {
    setSide('client')
    authStore.fetchMe.mockImplementation(async () => {
      authStore.isLoggedIn = true
    })
  })

  it('SSRで取得したカートがあれば、取り直さない(Hydrationの食い違いを防ぐ)', async () => {
    cartStore.loaded = true

    await authPlugin()

    expect(cartStore.fetch).not.toHaveBeenCalled()
    expect(onNuxtReadyMock).not.toHaveBeenCalled()
  })

  it('SSRで取得できていなければ、Hydrationの後に取得する', async () => {
    await authPlugin()

    expect(cartStore.fetch).not.toHaveBeenCalled()
    expect(onNuxtReadyMock).toHaveBeenCalledTimes(1)
    onNuxtReadyMock.mock.calls[0][0]()
    expect(cartStore.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('plugins/auth (サーバー)', () => {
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
