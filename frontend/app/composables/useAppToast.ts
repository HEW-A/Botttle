// 操作の結果を知らせるトースト(Nuxt UI の useToast)の出し方をそろえる composable
// 閉じるボタン(×)はアイコンを外部(Iconify)から取得するため出さない(数秒で自動的に閉じる)
// トーストはクライアントでしか表示されないため、SSR中に起きたエラーはクライアントで呼び直すこと
export function useAppToast() {
  const toast = useToast()

  function showSuccess(title: string) {
    toast.add({ title, color: 'success', close: false })
  }

  function showError(title: string) {
    toast.add({ title, color: 'error', close: false })
  }

  return { showSuccess, showError }
}
