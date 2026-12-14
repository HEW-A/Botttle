<template>
  <!-- 読み込み中 -->
  <div v-if="status === 'pending' && cards.length === 0" class="grid grid-cols-1 gap-6 sm:grid-cols-2" :class="gridColsClass">
    <div v-for="n in skeletonCount" :key="n" class="animate-pulse border border-slate-200 bg-white">
      <div class="aspect-[4/3] bg-slate-200" />
      <div class="flex flex-col gap-2 p-3.5">
        <div class="h-5 w-20 bg-slate-100" />
        <div class="h-5 w-full bg-slate-100" />
        <div class="h-6 w-24 bg-slate-100" />
      </div>
    </div>
  </div>

  <!-- 取得失敗 -->
  <p v-else-if="error" class="border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
    商品を読み込めませんでした。時間をおいて再度お試しください。
  </p>

  <!-- 0件 -->
  <p v-else-if="cards.length === 0" class="border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
    {{ emptyText }}
  </p>

  <div v-else class="grid grid-cols-1 gap-6 sm:grid-cols-2" :class="gridColsClass">
    <NuxtLink
      v-for="card in cards"
      :key="card.id"
      :to="`/chatbot/${card.id}`"
      class="flex flex-col border border-slate-200 bg-white transition-colors hover:border-primary"
    >
      <div class="flex aspect-[4/3] items-center justify-center overflow-hidden bg-slate-200 text-xs tracking-widest text-slate-600">
        <ProductThumbnail :src="card.thumbnailUrl" :alt="card.title">
          <span>NO IMAGE</span>
        </ProductThumbnail>
      </div>
      <div class="flex flex-col gap-2 p-3.5" :class="{ 'flex-1': detailed }">
        <span v-if="card.tag" :class="categoryTagClass(card.categoryId)">{{ card.tag }}</span>
        <h3 class="text-base font-bold text-slate-900">{{ card.title }}</h3>
        <span v-if="card.purchaseCount !== undefined" class="text-xs text-slate-500">
        購入数：{{ card.purchaseCount.toLocaleString('ja-JP') }}件
        </span>
        <template v-if="detailed">
          <p v-if="card.description" class="line-clamp-2 text-xs text-slate-500">{{ card.description }}</p>
          <div class="mt-auto flex items-end justify-between gap-2 pt-1.5">
            <span class="min-w-0 truncate text-xs text-slate-500">{{ card.seller ? `@${card.seller}` : '' }}</span>
            <span class="text-lg font-bold whitespace-nowrap text-slate-900">{{ card.priceLabel }}</span>
          </div>
        </template>
        <span v-else class="text-lg font-bold text-slate-900">{{ card.priceLabel }}</span>
      </div>
    </NuxtLink>
  </div>
</template>

<script setup lang="ts">
import type { Product } from '../../../types/product'

// 商品カードを並べる(既定は4列)。読み込み中・取得失敗・0件の表示もここで持つ
const props = withDefaults(
  defineProps<{
    products: Product[] | null | undefined
    /** useFetch の status */
    status: string
    error?: unknown
    emptyText?: string
    skeletonCount?: number
    /** 広い画面での列数。左に絞り込みパネルがある検索結果ページなどは 3 */
    columns?: 3 | 4
    /** 説明文と出品者も表示する(検索結果ページ用) */
    detailed?: boolean
  }>(),
  {
    error: null,
    emptyText: 'まだ出品がありません。',
    skeletonCount: 4,
    columns: 4,
    detailed: false,
  },
)

// Tailwind がクラス名を見つけられるよう、列数ごとのクラスは文字列のまま書く
const GRID_COLS_CLASSES = {
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
} as const
const gridColsClass = computed(() => GRID_COLS_CLASSES[props.columns])

const cards = computed(() => (props.products ?? []).map(toProductCard))
</script>
