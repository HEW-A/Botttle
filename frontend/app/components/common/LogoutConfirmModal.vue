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
      <div class="flex flex-col gap-6 px-6 py-7">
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
const loading = ref(false)

async function logout() {
  loading.value = true
  try {
    await authStore.logout()
  } finally {
    loading.value = false
    open.value = false
    router.push('/')
  }
}
</script>
