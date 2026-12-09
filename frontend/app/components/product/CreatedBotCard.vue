<!--
  自分のボット画面(本人だけが見る)のカード。
  商品カード(ProductCardGrid)と同じ見た目で、出品中/下書きのバッジを持つ。
  - 出品中：カード全体が商品ページへのリンク。右下の「編集する」だけ別のリンク
    (リンクの中にリンクは入れられないため、ボット名のリンクの範囲をカード全体に広げ、
     「編集する」をその上に重ねている)
  - 下書き：「テストする」「出品する」の2つのボタン
-->
<template>
  <article
    class="relative flex flex-col border border-slate-200 bg-white"
    :class="{ 'transition-colors hover:border-primary': bot.is_listed }"
  >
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
        <NuxtLink v-if="bot.is_listed" :to="`/chatbot/${bot.chatbot_id}`" class="after:absolute after:inset-0">{{ bot.bot_name }}</NuxtLink>
        <template v-else>{{ bot.bot_name }}</template>
      </h3>

      <span v-if="bot.price !== null" class="text-lg font-bold text-slate-900">{{ formatPrice(bot.price) }}</span>
      <span v-else class="text-sm text-slate-500">価格未設定</span>

      <span class="text-xs text-slate-500">
        <template v-if="bot.is_listed">販売 {{ bot.sales_count.toLocaleString('ja-JP') }}件 ・ </template>更新 {{ formatCreatedBotDate(bot.updated_at) }}
      </span>

      <div v-if="bot.is_listed" class="mt-auto flex justify-end pt-1">
        <!-- relative で、カード全体に広げたリンクより手前に出す -->
        <NuxtLink
          :to="`/chatbot/${bot.chatbot_id}/listing`"
          class="relative inline-flex items-center gap-1.5 text-sm font-bold text-primary hover:underline"
        >
          編集する
          <span class="sr-only">（{{ bot.bot_name }}）</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
        </NuxtLink>
      </div>
      <div v-else class="mt-auto flex gap-2 pt-1.5">
        <UButton variant="outline" :to="`/chatbot/${bot.chatbot_id}/test`" class="flex-1 justify-center px-2">テストする</UButton>
        <UButton :to="`/chatbot/${bot.chatbot_id}/listing`" class="flex-1 justify-center px-2">出品する</UButton>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { CreatedBot } from '../../../types/createdBot'

defineProps<{
  bot: CreatedBot
}>()
</script>
