<template>
  <CommonPageContainer>
    <CommonPageHeader
      title="お気に入り"
      :description="items.length > 0 ? `${items.length}件のボットをお気に入りに登録しています。` : undefined"
    />

    <div v-if="items.length > 0" class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
      <ProductFavoriteBotCard
        v-for="item in items"
        :key="item.chatbot_id"
        :item="item"
        :pending="favoriteStore.isPending(item.chatbot_id)"
        @remove="removeFavorite(item.chatbot_id)"
      />
    </div>

    <UCard v-else-if="pending" :ui="{ body: 'p-10 text-center sm:p-10' }">
      <p class="text-sm text-slate-500" role="status">お気に入りを読み込んでいます...</p>
    </UCard>

    <!-- 取得に失敗したときは「お気に入りが無い」と誤解されないよう、空の表示とは分ける -->
    <UCard v-else-if="error" :ui="{ body: 'flex flex-col items-center gap-4 p-10 text-center sm:p-10' }">
      <p class="text-sm text-slate-700" role="alert">お気に入りを読み込めませんでした。</p>
      <UButton variant="outline" @click="refresh()">再読み込み</UButton>
    </UCard>

    <UCard v-else :ui="{ body: 'flex flex-col items-center gap-4 p-10 text-center sm:p-10' }">
      <p class="text-sm text-slate-700">お気に入りに登録したボットはありません。</p>
      <UButton to="/main">チャットボットを探す</UButton>
    </UCard>
  </CommonPageContainer>
</template>

<script setup lang="ts">
definePageMeta({
  middleware: [
    'auth',
    // お気に入りは本人しか見られないため、他のユーザーのURLを開いたときは自分の一覧へ移す
    (to) => {
      const userId = useAuthStore().user?.user_id
      if (userId && to.params.user_id !== userId) return navigateTo(`/users/${userId}/favorite`, { replace: true })
    },
  ],
})

useHead({ title: 'お気に入り | botttle' })

const favoriteStore = useFavoriteStore()
const { items } = storeToRefs(favoriteStore)
const { showSuccess, showError } = useAppToast()

// 画面を開くたびに取り直す(SSRでも取得する)
// useAsyncData は undefined を返すと警告が出るため、取得できたことを true で返す
const { pending, error, refresh } = await useAsyncData('favorites', () => favoriteStore.fetch().then(() => true))

async function removeFavorite(chatbotId: string) {
  try {
    await favoriteStore.remove(chatbotId)
    showSuccess('お気に入りから外しました')
  } catch (e) {
    showError(favoriteErrorMessage(e))
  }
}
</script>
