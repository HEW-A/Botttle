import type { UserProfile, UserProfileUpdateResult } from '../../types/user'

/**
 * マイページ(/mypage 以下)で使う、ログイン中のユーザー自身のプロフィール。
 * 右上のプロフィールカードと各ページで同じ値を使うため、useState で共有する。
 * 購入などで所持コインや件数が変わったら、そのページから load() を呼び直す。
 */
export function useMyProfile() {
  const authStore = useAuthStore()
  const config = useRuntimeConfig()

  const profile = useState<UserProfile | null>('my-profile', () => null)
  const loading = useState('my-profile-loading', () => false)
  const loadError = useState('my-profile-error', () => '')

  async function load() {
    const userId = authStore.user?.user_id
    if (!userId) return

    // 別のユーザーでログインし直したときに、前のユーザーのプロフィールを見せない
    if (profile.value?.user_id !== userId) profile.value = null
    loading.value = true
    loadError.value = ''
    try {
      profile.value = await $fetch<UserProfile>(`/api/users/${userId}`, {
        baseURL: config.public.apiBase,
        credentials: 'include',
      })
    } catch (error) {
      const message = (error as { data?: { error?: string } } | null)?.data?.error
      loadError.value = message || 'プロフィールの読み込みに失敗しました。'
    } finally {
      loading.value = false
    }
  }

  /** プロフィールの編集を保存したあと、読み直さずに表示を書き換える */
  function applyUpdate(result: UserProfileUpdateResult) {
    if (!profile.value) return
    profile.value.username = result.username
    profile.value.developer_profile = result.developer_profile
  }

  return { profile, loading, loadError, load, applyUpdate }
}
