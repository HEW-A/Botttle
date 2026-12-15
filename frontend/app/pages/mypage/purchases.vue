<!--
  購入履歴(/mypage/purchases)。本人だけが見る。
  1行に1回の購入を、購入日時の新しい順に並べる。20件ずつ読み込み、続きは「もっと見る」で足す。
  レビューは商品ページのレビュー欄で書く(行の右のリンクから #reviews へ移動する)。
  「チャットする」は、チャット画面(/chat)へ chatbot_id を付けて移動する。
-->
<template>
  <div>
    <CommonPageHeader title="購入履歴" description="購入したボットの一覧です。レビューもここから書けます。" />

    <!-- 取得失敗(1ページ目) -->
    <UCard v-if="loadError && !purchases" :ui="{ body: 'flex flex-col items-center gap-4 px-8 py-16 text-center sm:px-8 sm:py-16' }">
      <p class="text-sm text-red-600" role="alert">{{ loadError }}</p>
      <UButton variant="outline" @click="loadFirstPage">再読み込み</UButton>
    </UCard>

    <!-- 読み込み中 -->
    <div v-else-if="!purchases" class="flex flex-col border border-slate-200 bg-white" role="status" aria-label="購入履歴を読み込んでいます">
      <div v-for="n in 3" :key="n" class="flex animate-pulse items-center gap-4 border-b border-slate-200 p-4 last:border-b-0">
        <div class="size-20 flex-none bg-slate-200" />
        <div class="flex flex-1 flex-col gap-2">
          <div class="h-4 w-24 bg-slate-100" />
          <div class="h-5 w-48 bg-slate-100" />
          <div class="h-4 w-32 bg-slate-100" />
        </div>
      </div>
    </div>

    <!-- 0件 -->
    <UCard v-else-if="purchases.length === 0" :ui="{ body: 'flex flex-col items-center gap-3 px-6 py-14 text-center sm:px-6 sm:py-14' }">
      <svg class="text-slate-400" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>
        <path d="M3 6h18"></path>
        <path d="M16 10a4 4 0 0 1-8 0"></path>
      </svg>
      <p class="text-base font-bold text-slate-900">まだ購入したボットはありません</p>
      <p class="text-sm text-slate-500">気になるボットを見つけて、使ってみましょう。</p>
      <UButton to="/main" class="mt-2">ボットを探す</UButton>
    </UCard>

    <template v-else>
      <ul class="flex flex-col border border-slate-200 bg-white">
        <li
          v-for="item in purchases"
          :key="item.purchase_id"
          class="flex flex-wrap items-center gap-4 border-b border-slate-200 p-4 last:border-b-0"
        >
          <NuxtLink
            :to="`/chatbot/${item.chatbot_id}`"
            class="flex size-20 flex-none items-center justify-center overflow-hidden bg-slate-200 text-[10px] tracking-widest text-slate-600"
            tabindex="-1"
            aria-hidden="true"
          >
            <ProductThumbnail :src="item.thumbnail_url" :alt="item.bot_name">
              <span>NO IMAGE</span>
            </ProductThumbnail>
          </NuxtLink>

          <div class="flex min-w-0 flex-1 basis-48 flex-col gap-1">
            <span class="text-xs text-slate-500">
              <time :datetime="item.purchsed_at">{{ formatCreatedBotDate(item.purchsed_at) }}</time> に購入
            </span>
            <NuxtLink :to="`/chatbot/${item.chatbot_id}`" class="truncate text-base font-bold text-slate-900 hover:text-primary">
              {{ item.bot_name }}
            </NuxtLink>
            <span class="truncate text-xs text-slate-500">
              {{ item.username ? `@${item.username}` : '退会したユーザー' }}<template v-if="item.category_name"> ・ {{ item.category_name }}</template>
            </span>
          </div>

          <div class="flex flex-none flex-col items-end gap-1.5">
            <span class="text-base font-bold text-slate-900">
              {{ item.paid_price !== null ? formatPrice(item.paid_price) : '-' }}
            </span>
            <NuxtLink
              v-if="item.review"
              :to="`/chatbot/${item.chatbot_id}#reviews`"
              class="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-primary"
            >
              <span class="text-amber-500" aria-hidden="true">{{ '★'.repeat(item.review.rating) }}<span class="text-slate-300">{{ '★'.repeat(5 - item.review.rating) }}</span></span>
              <span class="sr-only">★{{ item.review.rating }}で</span>レビュー済み
            </NuxtLink>
            <div class="flex flex-wrap justify-end gap-2">
              <UButton v-if="!item.review" :to="`/chatbot/${item.chatbot_id}#reviews`" size="sm" variant="outline">
                レビューを書く<span class="sr-only">（{{ item.bot_name }}）</span>
              </UButton>
              <!-- チャット画面は /chat?chatbot_id=... で、話すボットを受け取る想定(チャット画面は別タスクで作成中) -->
              <UButton :to="{ path: '/chat', query: { chatbot_id: item.chatbot_id } }" size="sm">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z"></path>
                </svg>
                チャットする<span class="sr-only">（{{ item.bot_name }}）</span>
              </UButton>
            </div>
          </div>
        </li>
      </ul>

      <p v-if="loadError" class="mt-4 text-center text-sm text-red-600" role="alert">{{ loadError }}</p>
      <div v-if="hasMore" class="mt-6 flex justify-center">
        <UButton variant="outline" :disabled="loadingMore" @click="loadMore">
          {{ loadingMore ? '読み込み中...' : 'もっと見る' }}
        </UButton>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { PurchaseHistoryItem } from '../../../types/purchase'

useHead({ title: '購入履歴 | botttle' })

// 1回に読み込む件数(API の既定値と同じ)
const PAGE_SIZE = 20

const config = useRuntimeConfig()

const purchases = ref<PurchaseHistoryItem[] | null>(null)
const loadError = ref('')
const loadingMore = ref(false)
// 最後に読み込んだページが PAGE_SIZE 件ちょうどなら、続きがあるかもしれない
const hasMore = ref(false)

function fetchPage(offset: number) {
  return $fetch<PurchaseHistoryItem[]>('/api/purchases', {
    baseURL: config.public.apiBase,
    credentials: 'include',
    query: { limit: PAGE_SIZE, offset },
  })
}

function errorMessageOf(error: unknown): string | undefined {
  return (error as { data?: { error?: string } } | null)?.data?.error
}

async function loadFirstPage() {
  loadError.value = ''
  purchases.value = null
  try {
    const page = await fetchPage(0)
    purchases.value = page
    hasMore.value = page.length === PAGE_SIZE
  } catch (error) {
    loadError.value = errorMessageOf(error) || '購入履歴の読み込みに失敗しました。'
  }
}

async function loadMore() {
  if (!purchases.value || loadingMore.value) return
  loadingMore.value = true
  loadError.value = ''
  try {
    const page = await fetchPage(purchases.value.length)
    purchases.value = [...purchases.value, ...page]
    hasMore.value = page.length === PAGE_SIZE
  } catch (error) {
    loadError.value = errorMessageOf(error) || '続きの読み込みに失敗しました。'
  } finally {
    loadingMore.value = false
  }
}

onMounted(loadFirstPage)
</script>
