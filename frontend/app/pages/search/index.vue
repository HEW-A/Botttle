<template>
  <CommonPageContainer size="wide">
    <CommonPageHeader :title="pageTitle" description="キーワードやカテゴリで絞り込めます。" />

    <div class="grid items-start gap-6 md:grid-cols-[17rem_minmax(0,1fr)]">
      <!-- 絞り込み(PC) -->
      <UCard as="aside" aria-label="絞り込み" class="sticky top-24 hidden md:block" :ui="{ body: 'p-0 sm:p-0' }">
        <SearchFilterPanel
          id-prefix="side"
          :q="conditions.q"
          :category-id="conditions.categoryId"
          :categories="categories"
          :categories-error="categoriesError"
          @search="onSearch"
          @select-category="onSelectCategory"
          @reset="onReset"
        />
      </UCard>

      <div class="flex min-w-0 flex-col gap-4">
        <!-- 条件と並び順 -->
        <UCard :ui="{ body: 'flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-4 sm:py-3.5' }">
          <UButton variant="outline" size="sm" class="md:hidden" @click="filterOpen = true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M3 5h18M6 12h12M10 19h4"></path>
            </svg>
            絞り込み
          </UButton>

          <div class="flex min-w-0 flex-1 flex-wrap gap-1.5">
            <button
              v-for="chip in activeChips"
              :key="chip.key"
              type="button"
              class="inline-flex h-7 items-center gap-1.5 rounded-control bg-slate-100 ps-2.5 pe-1.5 text-xs text-slate-800 transition-colors hover:bg-slate-200"
              :aria-label="`${chip.label} の条件を外す`"
              @click="chip.remove()"
            >
              {{ chip.label }}
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
                <path d="M18 6L6 18M6 6l12 12"></path>
              </svg>
            </button>
            <span v-if="activeChips.length === 0" class="text-sm text-slate-700">すべてのボット</span>
          </div>

          <span class="text-xs text-slate-500">{{ orderLabel }}</span>
        </UCard>

        <!-- キーワードの語数が多すぎて、超えた分を捨てたときの案内 -->
        <p v-if="conditions.termsTruncated" role="status" class="border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
          検索キーワードは{{ maxTerms }}語までです。{{ maxTerms + 1 }}語目以降は使わずに検索しました。
        </p>

        <!-- 0件(条件を変えてもらう案内を出すため、カードグリッドの0件表示は使わない) -->
        <UCard v-if="isEmpty" :ui="{ body: 'flex flex-col items-center gap-4 px-4 py-12 text-center sm:px-4 sm:py-12' }">
          <p class="text-base font-bold text-slate-900">
            {{ conditions.page > 1 ? 'このページにはボットがありません' : '条件に合うボットが見つかりませんでした' }}
          </p>
          <p class="text-sm text-slate-500">
            {{ conditions.page > 1 ? '最初のページから探してください。' : 'キーワードを変えるか、絞り込みの条件を減らしてください。' }}
          </p>
          <UButton v-if="conditions.page > 1" variant="outline" @click="goToPage(1)">最初のページへ</UButton>
          <UButton v-else-if="hasConditions" variant="outline" @click="onReset">条件をすべてクリア</UButton>
        </UCard>

        <ProductCardGrid
          v-else
          :products="visibleProducts"
          :status="status"
          :error="error"
          :columns="3"
          :skeleton-count="6"
          detailed
        />

        <!-- ページ送り。API が全体の件数を返さないため、次のページの有無は1件多く取得して判断する -->
        <nav v-if="showPager" class="mt-4 flex items-center justify-center gap-3" aria-label="ページ送り">
          <UButton variant="outline" :disabled="conditions.page <= 1" @click="goToPage(conditions.page - 1)">前へ</UButton>
          <span class="text-sm text-slate-700 tabular-nums">{{ conditions.page }}ページ目</span>
          <UButton variant="outline" :disabled="!hasNextPage" @click="goToPage(conditions.page + 1)">次へ</UButton>
        </nav>
      </div>
    </div>

    <!-- 絞り込み(スマホ) -->
    <USlideover v-model:open="filterOpen" side="left" title="絞り込み" :ui="{ body: 'p-0 sm:p-0' }">
      <template #body>
        <SearchFilterPanel
          id-prefix="drawer"
          :q="conditions.q"
          :category-id="conditions.categoryId"
          :categories="categories"
          :categories-error="categoriesError"
          @search="onSearch"
          @select-category="onSelectCategory"
          @reset="onReset"
        />
      </template>
    </USlideover>
  </CommonPageContainer>
</template>

<script setup lang="ts">
import type { SearchConditions } from '../../utils/search'

const route = useRoute()

// 検索条件は URL(?q=...&category=...&page=...)に持つ。共有・再読み込み・ブラウザの戻るでも同じ結果になる
const conditions = computed(() => parseSearchQuery(route.query))

const [
  { data: products, status, error },
  { data: categories, error: categoriesError },
] = await Promise.all([
  useProductList(() => ({
    q: conditions.value.q,
    categoryId: conditions.value.categoryId,
    // 次のページがあるかを知るため、1件多く取得する
    limit: SEARCH_PAGE_SIZE + 1,
    offset: (conditions.value.page - 1) * SEARCH_PAGE_SIZE,
  })),
  useCategories(),
])

const maxTerms = SEARCH_MAX_TERMS

const visibleProducts = computed(() => products.value.slice(0, SEARCH_PAGE_SIZE))
const hasNextPage = computed(() => products.value.length > SEARCH_PAGE_SIZE)
const isEmpty = computed(() => status.value === 'success' && products.value.length === 0)
const showPager = computed(() => !isEmpty.value && !error.value && (conditions.value.page > 1 || hasNextPage.value))
const hasConditions = computed(() => conditions.value.q !== '' || conditions.value.categoryId !== null)

const categoryName = computed(() => {
  const id = conditions.value.categoryId
  if (id === null) return null
  return categories.value.find((c) => c.category_id === id)?.category_name ?? `カテゴリ ${id}`
})

const pageTitle = computed(() => {
  if (conditions.value.q) return `「${conditions.value.q}」の検索結果`
  if (categoryName.value) return `${categoryName.value}のボット`
  return 'ボットを探す'
})

useHead({
  title: () => `${pageTitle.value} | botttle`,
})

// 並び順は API で決まる(キーワードありは名前の一致を優先、なしは新着順)
const orderLabel = computed(() => (conditions.value.q ? '名前に一致するものから表示' : '新着順'))

const activeChips = computed(() => {
  const chips: { key: string; label: string; remove: () => void }[] = []
  if (conditions.value.q) {
    chips.push({ key: 'q', label: `「${conditions.value.q}」`, remove: () => updateConditions({ q: '' }) })
  }
  if (categoryName.value) {
    chips.push({ key: 'category', label: categoryName.value, remove: () => updateConditions({ categoryId: null }) })
  }
  return chips
})

const filterOpen = ref(false)

// 条件を変えたら1ページ目に戻す
function updateConditions(patch: Partial<SearchConditions>) {
  filterOpen.value = false
  return navigateTo({ path: '/search', query: toSearchQuery({ ...conditions.value, page: 1, ...patch }) })
}

function onSearch(q: string) {
  updateConditions({ q })
}

function onSelectCategory(categoryId: number | null) {
  updateConditions({ categoryId })
}

function onReset() {
  updateConditions({ q: '', categoryId: null })
}

async function goToPage(page: number) {
  await updateConditions({ page })
  // 同じページ内のクエリの変更ではスクロール位置が変わらないため、一覧の先頭へ戻す
  window.scrollTo({ top: 0 })
}
</script>
