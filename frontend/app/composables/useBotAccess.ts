import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'

/**
 * ログイン中のユーザーが、そのチャットボットをチャットで使えるかどうか。
 * - checking: 確かめている途中
 * - none: 使えない(未購入・未ログイン・確かめられなかった)
 * - purchased: 購入済み
 * - creator: 自分が作ったボット
 */
export type BotAccess = 'checking' | 'none' | 'purchased' | 'creator'

/**
 * 商品詳細で「チャットする」ボタンを出すかどうかを決めるための composable。
 * チャット画面に入れるかどうかと同じ判定にするため、GET /api/bots/<chatbot_id>/chat-info を使う
 * (200 なら使える、403 なら未購入)。
 *
 * useBotChat は 401 でログイン画面へ移すが、商品を見ているだけの人を移さないよう、ここでは $fetch を直接呼ぶ。
 * 403 以外のエラー(401・500・通信エラー)も「使えない」として扱い、今までどおり購入ボタンを出す。
 * 購入済みかどうかは Cookie のログイン情報で判定されるため、check はブラウザ側(onMounted の後)で呼ぶこと。
 */
export function useBotAccess(chatbotId: MaybeRefOrGetter<string | undefined>) {
  const config = useRuntimeConfig()
  const authStore = useAuthStore()

  const result = ref<BotAccess>('checking')
  // ログインしていなければ確かめるまでもなく使えないので、SSR でも最初から購入ボタンを出せる
  const status = computed<BotAccess>(() => (authStore.isLoggedIn ? result.value : 'none'))

  // 商品やログイン状態が続けて変わったとき、古い結果で上書きしないための番号
  let seq = 0

  async function check() {
    const current = ++seq
    const id = toValue(chatbotId)
    if (!authStore.isLoggedIn || !id) {
      result.value = 'none'
      return
    }

    result.value = 'checking'
    try {
      const info = await $fetch<{ is_creator: boolean }>(`/api/bots/${encodeURIComponent(id)}/chat-info`, {
        baseURL: config.public.apiBase,
        credentials: 'include',
      })
      if (current === seq) result.value = info.is_creator ? 'creator' : 'purchased'
    } catch {
      if (current === seq) result.value = 'none'
    }
  }

  return { status, check }
}
