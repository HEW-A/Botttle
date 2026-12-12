<!--
  お気に入り一覧のカード。商品カード(ProductCardGrid の detailed)と同じ見た目で、右上にお気に入りから外すボタンを持つ。
  リンクの中にボタンは入れられないため、ボット名のリンクの範囲をカード全体に広げ、ボタンをその上に重ねている。
-->
<template>
  <article class="relative flex flex-col border border-slate-200 bg-white transition-colors hover:border-primary">
    <div class="flex aspect-[4/3] items-center justify-center overflow-hidden bg-slate-200 text-xs tracking-widest text-slate-600">
      <ProductThumbnail :src="item.thumbnail_url" :alt="item.bot_name">
        <span>NO IMAGE</span>
      </ProductThumbnail>
    </div>

    <div class="flex flex-1 flex-col gap-2 p-3.5">
      <!-- お気に入りAPIは category_id を返さないため、タグは共通の色にする -->
      <span v-if="item.category_name" :class="categoryTagClass(null)">{{ item.category_name }}</span>
      <h2 class="text-base font-bold text-slate-900">
        <NuxtLink :to="`/chatbot/${item.chatbot_id}`" class="after:absolute after:inset-0">{{ item.bot_name }}</NuxtLink>
      </h2>
      <p v-if="item.description" class="line-clamp-2 text-xs text-slate-500">{{ item.description }}</p>
      <div class="mt-auto flex items-end justify-between gap-2 pt-1.5">
        <span class="min-w-0 truncate text-xs text-slate-500">{{ item.username ? `@${item.username}` : '' }}</span>
        <span class="text-lg font-bold whitespace-nowrap text-slate-900">{{ formatPrice(item.price) }}</span>
      </div>
    </div>

    <button
      type="button"
      class="absolute top-2.5 right-2.5 flex size-9 cursor-pointer items-center justify-center border border-slate-200 bg-white text-primary hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50"
      :aria-label="`${item.bot_name}をお気に入りから外す`"
      title="お気に入りから外す"
      :disabled="pending"
      @click="emit('remove')"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />
      </svg>
    </button>
  </article>
</template>

<script setup lang="ts">
import type { FavoriteItem } from '../../../types/favorite'

defineProps<{
  item: FavoriteItem
  /** 解除の送信中かどうか */
  pending: boolean
}>()

const emit = defineEmits<{ remove: [] }>()
</script>
