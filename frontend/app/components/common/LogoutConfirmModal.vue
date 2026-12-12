<!--
  ログアウトの確認のモーダル。「ログアウトする」を押すとログアウトしてトップページへ移動する。
  開くのは呼び出し側(v-model:open)。
-->
<template>
  <UModal
    v-model:open="open"
    title="ログアウトしますか？"
    description="もう一度使うときは、ログインし直す必要があります。"
    :dismissible="!loading"
    :ui="{ content: 'sm:max-w-sm', footer: 'justify-end' }"
  >
    <!-- 閉じるボタンの既定のアイコンは外部(Iconify)から取得するため、SVG を直接描く -->
    <template #close>
      <UButton color="neutral" variant="ghost" size="sm" square aria-label="閉じる" class="absolute top-4 right-4" :disabled="loading">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M18 6L6 18M6 6l12 12" />
        </svg>
      </UButton>
    </template>

    <template #footer>
      <UButton variant="ghost" :disabled="loading" @click="open = false">キャンセル</UButton>
      <UButton :disabled="loading" @click="logout">
        {{ loading ? 'ログアウト中...' : 'ログアウトする' }}
      </UButton>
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
