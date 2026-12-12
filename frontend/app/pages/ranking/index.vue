<template>
  <CommonPageContainer>
    <div class="mb-10 flex flex-wrap items-end justify-between gap-4">
      <div class="flex flex-col gap-1.5">
        <h1 class="text-2xl font-bold text-slate-900">ランキング</h1>
        <p class="text-sm text-slate-500">購入数やレビューをもとに、よく選ばれているボットを紹介します。</p>
      </div>
      <nav aria-label="ランキングの種類" class="flex flex-wrap gap-2">
        <a
          v-for="section in sections"
          :key="section.kind.sort"
          :href="`#${section.kind.sort}`"
          class="inline-flex h-9 items-center rounded-control border border-slate-300 bg-white px-3.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
        >
          {{ section.kind.label }}
        </a>
      </nav>
    </div>

    <div class="flex flex-col gap-12">
      <section
        v-for="section in sections"
        :id="section.kind.sort"
        :key="section.kind.sort"
        :aria-labelledby="`${section.kind.sort}-title`"
        class="flex scroll-mt-24 flex-col gap-4"
      >
        <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b border-slate-200 pb-3">
          <div class="flex flex-col gap-1">
            <h2 :id="`${section.kind.sort}-title`" class="text-xl font-bold text-slate-900">{{ section.kind.title }}</h2>
            <p class="text-sm text-slate-500">{{ section.kind.description }}</p>
          </div>
          <NuxtLink
            :to="rankingSearchLink(section.kind.sort)"
            class="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline"
          >
            すべて見る
            <span class="sr-only">（{{ section.kind.title }}）</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </NuxtLink>
        </div>

        <div v-if="section.status.value === 'pending' && section.data.value.length === 0" class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="n in RANKING_TOP_COUNT" :key="n" class="h-80 animate-pulse border border-slate-200 bg-white" />
        </div>
        <p v-else-if="section.error.value" class="border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
          ランキングを読み込めませんでした。時間をおいて再度お試しください。
        </p>
        <p v-else-if="section.data.value.length === 0" class="border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
          まだランキングに載っているボットがありません。
        </p>
        <ol v-else class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="(product, index) in section.data.value" :key="product.chatbot_id">
            <RankingCard :product="product" :rank="index + 1" :sort="section.kind.sort" />
          </li>
        </ol>
      </section>
    </div>
  </CommonPageContainer>
</template>

<script setup lang="ts">
useHead({ title: 'ランキング | botttle' })

// 種類ごとに上位だけを取得して、縦に並べる
const sections = RANKING_KINDS.map((kind) => ({
  kind,
  ...useProductRanking(kind.sort, RANKING_TOP_COUNT),
}))
</script>
