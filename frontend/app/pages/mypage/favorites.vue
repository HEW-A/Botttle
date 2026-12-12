<!--
  お気に入り(/mypage/favorites)。本人だけが見る。
  カード右上の塗った星(BotArena の ★ と同じ amber)を押すと、お気に入りから外す。
  カード全体は商品ページへのリンク。リンクの中にボタンは入れられないため、
  ボット名のリンクの範囲をカード全体に広げ、星のボタンをその上に重ねている(CreatedBotCard と同じ作り)。
-->
<template>
  <div>
    <CommonPageHeader
      title="お気に入り"
      :description="favorites && favorites.length > 0 ? `${favorites.length}件のボットをお気に入りに登録しています。` : 'お気に入りに登録したボットの一覧です。'"
    />

    <!-- 取得失敗 -->
    <UCard v-if="loadError" :ui="{ body: 'flex flex-col items-center gap-4 px-8 py-16 text-center sm:px-8 sm:py-16' }">
      <p class="text-sm text-red-600" role="alert">{{ loadError }}</p>
      <UButton variant="outline" @click="load">再読み込み</UButton>
    </UCard>

    <!-- 読み込み中 -->
    <div v-else-if="!favorites" class="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="お気に入りを読み込んでいます">
      <div v-for="n in 3" :key="n" class="animate-pulse border border-slate-200 bg-white">
        <div class="aspect-[4/3] bg-slate-200" />
        <div class="flex flex-col gap-2 p-3.5">
          <div class="h-5 w-20 bg-slate-100" />
          <div class="h-5 w-full bg-slate-100" />
          <div class="h-6 w-24 bg-slate-100" />
        </div>
      </div>
    </div>

    <!-- 0件 -->
    <UCard v-else-if="favorites.length === 0" :ui="{ body: 'flex flex-col items-center gap-3 px-6 py-14 text-center sm:px-6 sm:py-14' }">
      <svg class="text-slate-400" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3z"></path>
      </svg>
      <p class="text-base font-bold text-slate-900">お気に入りはまだありません</p>
      <p class="text-sm text-slate-500">気になるボットの商品ページで星を押すと、ここに表示されます。</p>
      <UButton to="/main" class="mt-2">ボットを探す</UButton>
    </UCard>

    <div v-else class="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
      <article
        v-for="item in favorites"
        :key="item.chatbot_id"
        class="relative flex flex-col border border-slate-200 bg-white transition-colors hover:border-primary"
      >
        <div class="flex aspect-[4/3] items-center justify-center overflow-hidden bg-slate-200 text-xs tracking-widest text-slate-600">
          <ProductThumbnail :src="item.thumbnail_url" :alt="item.bot_name">
            <span>NO IMAGE</span>
          </ProductThumbnail>
        </div>

        <!-- z-10 で、カード全体に広げたリンクより手前に出す -->
        <button
          type="button"
          class="absolute top-2 right-2 z-10 flex size-10 items-center justify-center bg-white/90 text-amber-500 transition-colors hover:bg-white hover:text-amber-600 disabled:opacity-60"
          :aria-label="`${item.bot_name}をお気に入りから外す`"
          title="お気に入りから外す"
          :disabled="removingIds.has(item.chatbot_id)"
          @click="remove(item)"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3z"></path>
          </svg>
        </button>

        <div class="flex flex-1 flex-col gap-2 p-3.5">
          <!-- お気に入りAPIはカテゴリIDを返さないため、タグの色は既定の色になる -->
          <span v-if="item.category_name" :class="categoryTagClass(null)">{{ item.category_name }}</span>
          <h3 class="text-base font-bold text-slate-900">
            <NuxtLink :to="`/chatbot/${item.chatbot_id}`" class="after:absolute after:inset-0">{{ item.bot_name }}</NuxtLink>
          </h3>
          <div class="mt-auto flex items-end justify-between gap-2 pt-1">
            <span class="min-w-0 truncate text-xs text-slate-500">{{ item.username ? `@${item.username}` : '' }}</span>
            <span class="text-lg font-bold whitespace-nowrap text-slate-900">{{ formatPrice(item.price) }}</span>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { FavoriteItem } from '../../../types/favorite'

useHead({ title: 'お気に入り | botttle' })

const config = useRuntimeConfig()
const { showSuccess, showError } = useAppToast()

const favorites = ref<FavoriteItem[] | null>(null)
const loadError = ref('')
const removingIds = ref(new Set<string>())

function errorMessageOf(error: unknown): string | undefined {
  return (error as { data?: { error?: string } } | null)?.data?.error
}

function statusCodeOf(error: unknown): number | undefined {
  const e = error as { statusCode?: number; status?: number } | null
  return e?.statusCode ?? e?.status
}

function dropFromList(chatbotId: string) {
  favorites.value = favorites.value?.filter((favorite) => favorite.chatbot_id !== chatbotId) ?? null
}

async function load() {
  loadError.value = ''
  favorites.value = null
  try {
    favorites.value = await $fetch<FavoriteItem[]>('/api/favorites', {
      baseURL: config.public.apiBase,
      credentials: 'include',
    })
  } catch (error) {
    loadError.value = errorMessageOf(error) || 'お気に入りの読み込みに失敗しました。'
  }
}

async function remove(item: FavoriteItem) {
  if (removingIds.value.has(item.chatbot_id)) return
  removingIds.value.add(item.chatbot_id)
  try {
    await $fetch(`/api/favorites/${item.chatbot_id}`, {
      baseURL: config.public.apiBase,
      method: 'DELETE',
      credentials: 'include',
    })
    dropFromList(item.chatbot_id)
    showSuccess(`「${item.bot_name}」をお気に入りから外しました`)
  } catch (error) {
    // 別のタブなどで既に外していたときは、一覧から消すだけにする
    if (statusCodeOf(error) === 404) {
      dropFromList(item.chatbot_id)
      return
    }
    showError(errorMessageOf(error) || 'お気に入りから外せませんでした。時間をおいて再度お試しください。')
  } finally {
    removingIds.value.delete(item.chatbot_id)
  }
}

onMounted(load)
</script>
