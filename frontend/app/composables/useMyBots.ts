import type { CreatedBot, CreatedBotsResponse } from '../../types/createdBot'

/**
 * マイページで使う、ログイン中のユーザーが作ったボットの一覧(出品中と下書き)。
 * 「自分のボット」のページと、メニューの下書きの件数のバッジで同じ値を使うため、useState で共有する。
 */
export function useMyBots() {
  const authStore = useAuthStore()
  const config = useRuntimeConfig()

  const bots = useState<CreatedBot[] | null>('my-bots', () => null)
  const ownerId = useState<string | null>('my-bots-owner', () => null)
  const loading = useState('my-bots-loading', () => false)
  const loadError = useState('my-bots-error', () => '')

  async function load() {
    const userId = authStore.user?.user_id
    if (!userId || loading.value) return

    // 別のユーザーでログインし直したときに、前のユーザーのボットを見せない
    if (ownerId.value !== userId) bots.value = null
    loading.value = true
    loadError.value = ''
    try {
      const data = await $fetch<CreatedBotsResponse>(`/api/users/${userId}/bots`, {
        baseURL: config.public.apiBase,
        credentials: 'include',
      })
      bots.value = data.bots
      ownerId.value = userId
    } catch (error) {
      const message = (error as { data?: { error?: string } } | null)?.data?.error
      loadError.value = message || 'ボットの一覧の読み込みに失敗しました。'
    } finally {
      loading.value = false
    }
  }

  const split = computed(() => splitCreatedBots(bots.value ?? []))

  return { bots, loading, loadError, load, split }
}
