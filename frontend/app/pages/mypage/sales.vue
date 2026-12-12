<!--
  売上・出品履歴(/mypage/sales)。本人だけが見る。
  今ある API(/api/users/:id/bots の sales_count)で出せる、ボットごとの販売数だけを表示する。
  売上の金額と、1件ずつの取引の記録は、返す API ができてから足す。
  一覧は親(pages/mypage.vue)が読み込んだもの(useMyBots)を使う。
-->
<template>
  <div>
    <CommonPageHeader title="売上・出品履歴" description="出品したボットが何件売れたかを確認できます。" />

    <!-- 取得失敗 -->
    <UCard v-if="loadError && !bots" :ui="{ body: 'flex flex-col items-center gap-4 px-8 py-16 text-center sm:px-8 sm:py-16' }">
      <p class="text-sm text-red-600" role="alert">{{ loadError }}</p>
      <UButton variant="outline" @click="load">再読み込み</UButton>
    </UCard>

    <!-- 読み込み中 -->
    <div v-else-if="!bots" class="flex animate-pulse flex-col gap-6" role="status" aria-label="販売の状況を読み込んでいます">
      <div class="grid grid-cols-3 border border-slate-200 bg-white">
        <div v-for="n in 3" :key="n" class="flex flex-col gap-2 px-5 py-4">
          <div class="h-3 w-16 bg-slate-100" />
          <div class="h-7 w-12 bg-slate-200" />
        </div>
      </div>
      <div class="h-48 border border-slate-200 bg-white" />
    </div>

    <template v-else>
      <dl class="mb-6 grid grid-cols-1 border border-slate-200 bg-white sm:grid-cols-3">
        <div class="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:border-r sm:border-b-0">
          <dt class="text-xs text-slate-500">販売した数（合計）</dt>
          <dd class="text-2xl font-bold text-slate-900">{{ totalSales.toLocaleString('ja-JP') }}<span class="ml-1 text-sm font-normal text-slate-500">件</span></dd>
        </div>
        <div class="flex flex-col gap-1 border-b border-slate-200 px-5 py-4 sm:border-r sm:border-b-0">
          <dt class="text-xs text-slate-500">出品中のボット</dt>
          <dd class="text-2xl font-bold text-slate-900">{{ listedCount.toLocaleString('ja-JP') }}<span class="ml-1 text-sm font-normal text-slate-500">件</span></dd>
        </div>
        <div class="flex flex-col gap-1 px-5 py-4">
          <dt class="text-xs text-slate-500">売上金額</dt>
          <dd class="text-sm text-slate-500">準備中</dd>
        </div>
      </dl>

      <!-- 0件 -->
      <UCard v-if="rows.length === 0" :ui="{ body: 'flex flex-col items-center gap-3 px-6 py-14 text-center sm:px-6 sm:py-14' }">
        <svg class="text-slate-400" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 3v18h18"></path>
          <path d="M7 15l4-4 3 3 5-6"></path>
        </svg>
        <p class="text-base font-bold text-slate-900">まだ出品しているボットはありません</p>
        <p class="text-sm text-slate-500">ボットを出品すると、売れた数がここに表示されます。</p>
        <UButton to="/mypage/bots" variant="outline" class="mt-2">自分のボットを見る</UButton>
      </UCard>

      <section v-else aria-labelledby="sales-by-bot-title">
        <div class="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="sales-by-bot-title" class="text-base font-bold text-slate-900">ボットごとの販売数</h2>
          <span class="text-xs text-slate-500">売れた数が多い順</span>
        </div>

        <ul class="flex flex-col border border-slate-200 bg-white">
          <li
            v-for="bot in rows"
            :key="bot.chatbot_id"
            class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 px-4 py-3.5 last:border-b-0"
          >
            <div class="flex min-w-0 flex-1 basis-48 flex-col gap-1">
              <div class="flex min-w-0 items-center gap-2">
                <span
                  class="flex-none px-1.5 py-px text-xs font-bold text-white"
                  :class="bot.is_listed ? 'bg-primary' : 'bg-slate-500'"
                >{{ bot.is_listed ? '出品中' : '出品停止' }}</span>
                <NuxtLink
                  :to="bot.is_listed ? `/chatbot/${bot.chatbot_id}` : `/chatbot/${bot.chatbot_id}/test`"
                  class="truncate text-sm font-bold text-slate-900 hover:text-primary"
                >{{ bot.bot_name }}</NuxtLink>
              </div>
              <span class="text-xs text-slate-500">
                {{ bot.price !== null ? formatPrice(bot.price) : '価格未設定' }} ・ 更新 {{ formatCreatedBotDate(bot.updated_at) }}
              </span>
            </div>

            <span class="flex-none text-lg font-bold text-slate-900">
              {{ bot.sales_count.toLocaleString('ja-JP') }}<span class="ml-1 text-xs font-normal text-slate-500">件</span>
            </span>

            <NuxtLink
              :to="`/chatbot/${bot.chatbot_id}/listing`"
              class="inline-flex flex-none items-center gap-1 text-sm font-bold text-primary hover:underline"
            >
              {{ bot.is_listed ? '編集する' : '出品する' }}<span class="sr-only">（{{ bot.bot_name }}）</span>
            </NuxtLink>
          </li>
        </ul>

        <p class="mt-4 text-xs text-slate-500">売上金額と、1件ずつの取引の記録は準備中です。</p>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
useHead({ title: '売上・出品履歴 | botttle' })

const { bots, loadError, load } = useMyBots()

// 出品中のボットと、出品をやめたが売れたことのあるボット(下書きに戻ったもの)を並べる
const rows = computed(() => salesRows(bots.value ?? []))
const totalSales = computed(() => rows.value.reduce((sum, bot) => sum + bot.sales_count, 0))
const listedCount = computed(() => rows.value.filter((bot) => bot.is_listed).length)
</script>
