<!--
  作成したボット画面(本人だけが見る)のカード。
  商品カード(ProductCardGrid)と同じ見た目で、出品中/下書きのバッジと操作ボタンを持つ。
  カードの中にボタンを置くため、カード全体はリンクにしていない。
-->
<template>
  <article class="flex flex-col border border-slate-200 bg-white">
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

      <h3 class="text-base font-bold text-slate-900">{{ bot.bot_name }}</h3>

      <span v-if="bot.price !== null" class="text-lg font-bold text-slate-900">{{ formatPrice(bot.price) }}</span>
      <span v-else class="text-sm text-slate-500">価格未設定</span>

      <span class="text-xs text-slate-500">
        <template v-if="bot.is_listed">販売 {{ bot.sales_count.toLocaleString('ja-JP') }}件 ・ </template>更新 {{ formatCreatedBotDate(bot.updated_at) }}
      </span>

      <p v-if="missing.length > 0" class="flex items-center gap-1.5 border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
        <svg class="flex-none" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9"></circle>
          <path d="M12 7v6M12 16.5v.5"></path>
        </svg>
        出品前に設定：{{ missing.join('・') }}
      </p>

      <div class="mt-auto flex gap-2 pt-1.5">
        <template v-if="bot.is_listed">
          <UButton variant="outline" :to="`/chatbot/${bot.chatbot_id}`" class="flex-1 justify-center px-2">商品ページ</UButton>
          <UButton :to="`/chatbot/${bot.chatbot_id}/listing`" class="flex-1 justify-center px-2">編集する</UButton>
        </template>
        <template v-else>
          <UButton variant="outline" :to="`/chatbot/${bot.chatbot_id}/test`" class="flex-1 justify-center px-2">テストする</UButton>
          <UButton :to="`/chatbot/${bot.chatbot_id}/listing`" class="flex-1 justify-center px-2">出品する</UButton>
        </template>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import type { CreatedBot } from '../../../types/createdBot'

const props = defineProps<{
  bot: CreatedBot
}>()

// 下書きのときだけ、出品前に設定が必要な項目を表示する
const missing = computed(() => (props.bot.is_listed ? [] : missingListingFields(props.bot)))
</script>
