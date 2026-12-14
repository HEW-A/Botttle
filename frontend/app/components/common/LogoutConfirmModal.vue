<!--
  ログアウトの確認のモーダル(「ログアウトしますか？」と、キャンセル/ログアウトするの2つのボタンだけ)。
  「ログアウトする」を押すとログアウトしてトップページへ移動する。開くのは呼び出し側(v-model:open)。
-->
<template>
  <!-- title は読み上げ用(#content を使うと画面には出ず、ダイアログの名前になる) -->
  <UModal
    v-model:open="open"
    title="ログアウトしますか？"
    :dismissible="!loading"
    :ui="{ content: 'sm:max-w-xs' }"
  >
    <template #content>
      <!-- UModal の中身は子要素の間に区切り線が付くため、閉じるボタンも同じ要素の中に置く -->
      <div class="flex flex-col gap-6 px-6 pt-10 pb-6">
        <CommonModalCloseButton label="キャンセル" :disabled="loading" @click="open = false" />
        <p class="text-center text-base font-bold text-slate-900">ログアウトしますか？</p>
        <div class="grid grid-cols-2 gap-3">
          <UButton variant="outline" block class="justify-center" :disabled="loading" @click="open = false">キャンセル</UButton>
          <UButton block class="justify-center" :disabled="loading" @click="logout">
            {{ loading ? 'ログアウト中...' : 'ログアウトする' }}
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>

<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

const authStore = useAuthStore()
const router = useRouter()
const { showError } = useAppToast()
const loading = ref(false)

// トップへ移動するのはログアウトできたときだけ。
// 失敗したとき(API のエラーなど)はログインしたままなので、モーダルを開いたままにしてエラーを知らせる
async function logout() {
  loading.value = true
  try {
    await authStore.logout()
    open.value = false
    router.push('/')
  } catch {
    showError('ログアウトできませんでした。時間をおいて再度お試しください。')
  } finally {
    loading.value = false
  }
}
</script>
