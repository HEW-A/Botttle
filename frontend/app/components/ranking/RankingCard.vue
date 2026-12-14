<!-- ランキングのトップに並べる上位のカード。そのランキングの決め手になる数字を大きく出す -->
<script setup lang="ts">
import type { RankedProduct, RankingSort } from '../../../types/product'

const props = defineProps<{
  product: RankedProduct
  rank: number
  sort: RankingSort
}>()

const metric = computed(() => rankingMetric(props.product, props.sort))
</script>

<template>
  <NuxtLink
    :to="`/chatbot/${product.chatbot_id}`"
    class="flex h-full flex-col border border-slate-200 bg-white transition-colors hover:border-primary"
  >
    <div class="relative flex aspect-video items-center justify-center overflow-hidden bg-slate-200 text-xs tracking-widest text-slate-600">
      <ProductThumbnail :src="product.thumbnail_url" :alt="product.bot_name">
        <span>NO IMAGE</span>
      </ProductThumbnail>
      <RankingRankBadge :rank="rank" class="absolute top-0 left-0" />
    </div>

    <div class="flex flex-1 flex-col gap-2 p-4">
      <span v-if="product.category_name" :class="categoryTagClass(product.category_id)">{{ product.category_name }}</span>
      <h3 class="text-base leading-snug font-bold text-slate-900">{{ product.bot_name }}</h3>
      <span v-if="product.username" class="text-xs text-slate-500">@{{ product.username }}</span>

      <p class="flex flex-wrap items-baseline gap-x-2 gap-y-1 pt-1">
        <span class="text-xs text-slate-600">{{ metric.label }}</span>
        <span class="text-2xl font-bold text-slate-900 tabular-nums">{{ metric.value }}</span>
        <span v-if="metric.sub" class="text-xs text-slate-500">{{ metric.sub }}</span>
      </p>

      <div class="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        <span class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
          <span class="inline-flex items-center gap-1">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="#f59e0b" aria-hidden="true">
              <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 17.2l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8z" />
            </svg>
            <span class="sr-only">評価</span>{{ formatRatingSummary(product) }}
          </span>
          <span>購入 {{ product.purchase_count.toLocaleString('ja-JP') }}回</span>
        </span>
        <span class="text-lg font-bold whitespace-nowrap text-slate-900">{{ formatPrice(product.price) }}</span>
      </div>
    </div>
  </NuxtLink>
</template>
