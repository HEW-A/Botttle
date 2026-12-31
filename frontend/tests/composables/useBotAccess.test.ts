import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'

// Nuxt の自動インポートはグローバルに用意し、その後で composable を動的 import する
const fetchMock = vi.fn()
const navigateToMock = vi.fn()
const authStore = reactive({ isLoggedIn: true })

vi.stubGlobal('$fetch', fetchMock)
vi.stubGlobal('useRuntimeConfig', () => ({ public: { apiBase: 'http://api.test' } }))
vi.stubGlobal('navigateTo', navigateToMock)
vi.stubGlobal('useAuthStore', () => authStore)

const { useBotAccess } = await import('../../app/composables/useBotAccess')

const BOT = '11111111-1111-1111-1111-111111111111'

function fetchError(statusCode: number) {
  return Object.assign(new Error(`HTTP ${statusCode}`), { statusCode })
}

beforeEach(() => {
  authStore.isLoggedIn = true
  fetchMock.mockReset()
  navigateToMock.mockReset()
})

describe('useBotAccess', () => {
  it('購入者なら purchased になる', async () => {
    fetchMock.mockResolvedValueOnce({ chatbot_id: BOT, bot_name: 'ボット', thumbnail_url: null, is_creator: false })
    const { status, check } = useBotAccess(BOT)

    await check()

    expect(status.value).toBe('purchased')
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/bots/${BOT}/chat-info`,
      expect.objectContaining({ baseURL: 'http://api.test', credentials: 'include' }),
    )
  })

  it('作成者なら creator になる', async () => {
    fetchMock.mockResolvedValueOnce({ chatbot_id: BOT, bot_name: 'ボット', thumbnail_url: null, is_creator: true })
    const { status, check } = useBotAccess(BOT)

    await check()

    expect(status.value).toBe('creator')
  })

  it('確かめている間は checking になる', async () => {
    let resolve: (value: unknown) => void = () => {}
    fetchMock.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const { status, check } = useBotAccess(BOT)

    const pending = check()
    expect(status.value).toBe('checking')

    resolve({ is_creator: false })
    await pending
    expect(status.value).toBe('purchased')
  })

  it.each([403, 404, 500])('%i のときは none になる', async (statusCode) => {
    fetchMock.mockRejectedValueOnce(fetchError(statusCode))
    const { status, check } = useBotAccess(BOT)

    await check()

    expect(status.value).toBe('none')
  })

  it('401 でも none にするだけで、ログイン画面へは移さない', async () => {
    fetchMock.mockRejectedValueOnce(fetchError(401))
    const { status, check } = useBotAccess(BOT)

    await check()

    expect(status.value).toBe('none')
    expect(navigateToMock).not.toHaveBeenCalled()
  })

  it('通信エラーのときも none になる', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const { status, check } = useBotAccess(BOT)

    await check()

    expect(status.value).toBe('none')
  })

  it('未ログインなら、APIを呼ばずに最初から none になる', async () => {
    authStore.isLoggedIn = false
    const { status, check } = useBotAccess(BOT)

    expect(status.value).toBe('none')
    await check()

    expect(status.value).toBe('none')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('商品のIDがまだ無いときは、APIを呼ばずに none になる', async () => {
    const { status, check } = useBotAccess(() => undefined)

    await check()

    expect(status.value).toBe('none')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('続けて確かめ直したときは、古い結果で上書きしない', async () => {
    let resolveOld: (value: unknown) => void = () => {}
    fetchMock.mockReturnValueOnce(new Promise((r) => (resolveOld = r)))
    fetchMock.mockRejectedValueOnce(fetchError(403))
    const id = ref(BOT)
    const { status, check } = useBotAccess(id)

    const oldCheck = check()
    id.value = '22222222-2222-2222-2222-222222222222'
    await check()
    resolveOld({ is_creator: false })
    await oldCheck

    expect(status.value).toBe('none')
  })
})
