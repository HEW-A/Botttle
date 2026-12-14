<!--
  自分のボット画面(本人だけが見る)のカード。
  商品カード(ProductCardGrid)と同じ見た目で、出品中/下書きのバッジを持つ。
  カード全体はボットそのものを見る画面へのリンク(出品中は商品ページ、下書きはテスト画面)。
  右下の文字リンクは、どちらも出品の入力画面へ移動する(出品中は「編集する」、下書きは「出品する」)。
  リンクの中にリンクは入れられないため、ボット名のリンクの範囲をカード全体に広げ、
  右下の文字リンクをその上に重ねている。
-->
<template>
  <article class="relative flex flex-col border border-slate-200 bg-white transition-colors hover:border-primary">
    <div class="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-slate-200 text-xs tracking-widest text-slate-600">
      <ProductThumbnail :src="bot.thumbnail_url" :alt="bot.bot_name">
        <span>NO IMAGE</span>
      </ProductThumbnail>
      <span
        class="absolute top-2.5 left-2.5 px-2 py-0.5 text-xs font-bold tracking-normal text-white"
        :class="bot.is_listed ? 'bg-primary' : 'bg-slate-700'"
      >
        {{ bot.is_listed ? '出品中' : '下書き' }}
      </span>
    </div>

    <div class="flex flex-1 flex-col gap-2 p-3.5">
      <span v-if="bot.category_name" :class="categoryTagClass(bot.category_id)">{{ bot.category_name }}</span>
      <span v-else class="inline-flex w-fit items-center border border-dashed border-slate-400 px-2.5 py-1 text-xs text-slate-600">カテゴリ未設定</span>

      <h3 class="text-base font-bold text-slate-900">
        <NuxtLink :to="cardLink" class="after:absolute after:inset-0">{{ bot.bot_name }}</NuxtLink>
      </h3>

      <span v-if="bot.price !== null" class="text-lg font-bold text-slate-900">{{ formatPrice(bot.price) }}</span>
      <span v-else class="text-sm text-slate-500">価格未設定</span>

      <span class="text-xs text-slate-500">
        <template v-if="bot.is_listed">販売 {{ bot.sales_count.toLocaleString('ja-JP') }}件 ・ </template>更新 {{ formatCreatedBotDate(bot.updated_at) }}
      </span>

      <div class="mt-auto flex justify-end pt-1">
        <!-- relative で、カード全体に広げたリンクより手前に出す -->
        <NuxtLink
          :to="`/chatbot/${bot.chatbot_id}/listing`"
          class="relative inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
        >
          {{ bot.is_listed ? '編集する' : '出品する' }}
          <span class="sr-only">（{{ bot.bot_name }}）</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </NuxtLink>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { CreatedBot } from '../../../types/createdBot'

const props = defineProps<{
  bot: CreatedBot
}>()

// 出品中は商品ページ、下書きは(商品ページがまだ無いので)テスト画面を開く
const cardLink = computed(() =>
  props.bot.is_listed ? `/chatbot/${props.bot.chatbot_id}` : `/chatbot/${props.bot.chatbot_id}/test`,
)
</script>
