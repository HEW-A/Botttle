<!--
  検索結果ページの絞り込み(キーワード・カテゴリ)。
  PC では左の列に、スマホではスライドオーバーの中に置く。条件の変更は emit で親(ページ)に伝え、URL の更新は親が行う
-->
<template>
  <div class="flex flex-col">
    <section class="flex flex-col gap-3 p-5">
      <CommonSectionTitle size="sm">キーワード</CommonSectionTitle>
      <form role="search" @submit.prevent="emit('search', keyword)">
        <UInput
          :id="`${idPrefix}-keyword`"
          v-model="keyword"
          class="w-full"
          placeholder="ボット名・説明で検索"
          aria-label="キーワード"
          :maxlength="maxKeywordLength"
          :ui="{ base: 'pe-11' }"
        >
          <template #trailing>
            <UButton type="submit" variant="ghost" size="sm" square aria-label="この条件で検索" class="size-8 justify-center px-0">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7"></circle>
                <path d="M21 21l-4.3-4.3"></path>
              </svg>
            </UButton>
          </template>
        </UInput>
      </form>
    </section>

    <section class="flex flex-col gap-3 border-t border-slate-200 p-5">
      <CommonSectionTitle size="sm">カテゴリ</CommonSectionTitle>
      <p v-if="categoriesError" class="text-sm text-slate-500">カテゴリを読み込めませんでした。</p>
      <ul v-else class="flex flex-col" role="radiogroup" aria-label="カテゴリ">
        <li v-for="option in options" :key="option.key">
          <input
            :id="`${idPrefix}-cat-${option.key}`"
            type="radio"
            :name="`${idPrefix}-category`"
            class="peer sr-only"
            :checked="option.id === categoryId"
            @change="emit('select-category', option.id)"
          />
          <label
            :for="`${idPrefix}-cat-${option.key}`"
            class="flex cursor-pointer items-center gap-2.5 border-l-2 border-transparent px-2.5 py-2.5 text-sm text-slate-700 hover:bg-slate-50 peer-checked:border-primary peer-checked:bg-primary-50 peer-checked:font-bold peer-checked:text-primary-700 peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-primary"
          >
            <svg
              class="flex-none"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
              v-html="option.icon"
            />
            <span>{{ option.name }}</span>
            <span v-if="option.count !== null" class="ml-auto text-xs font-normal text-slate-400 tabular-nums">
              {{ option.count.toLocaleString('ja-JP') }}
            </span>
          </label>
        </li>
      </ul>
    </section>

    <div class="border-t border-slate-200 p-5">
      <UButton variant="outline" block :disabled="!hasConditions" @click="emit('reset')">条件をすべてクリア</UButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Category } from '../../../types/product'

const props = defineProps<{
  /** 同じページに2つ置く(PC用・スマホ用)ため、input の id が重ならないように付ける接頭辞 */
  idPrefix: string
  q: string
  categoryId: number | null
  categories: Category[]
  categoriesError?: unknown
}>()

const emit = defineEmits<{
  search: [q: string]
  'select-category': [categoryId: number | null]
  reset: []
}>()

const maxKeywordLength = SEARCH_QUERY_MAX_LENGTH

// 入力中の文字。URL の q が変わったら(ヘッダーから検索した・条件をクリアしたなど)入れ直す
const keyword = ref(props.q)
watch(
  () => props.q,
  (q) => {
    keyword.value = q
  },
)

const hasConditions = computed(() => props.q !== '' || props.categoryId !== null)

// 「すべて」+ カテゴリの選択肢。
// カテゴリの商品数は API がキーワードを考慮しない全体の数なので、キーワード検索中は出さない
const ALL_ICON =
  '<rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect>'
const options = computed(() => {
  const showCounts = props.q === ''
  return [
    {
      key: 'all',
      id: null,
      name: 'すべて',
      icon: ALL_ICON,
      count: showCounts ? props.categories.reduce((sum, c) => sum + c.product_count, 0) : null,
    },
    ...props.categories.map((c) => ({
      key: String(c.category_id),
      id: c.category_id,
      name: c.category_name,
      icon: categoryIcon(c.category_id),
      count: showCounts ? c.product_count : null,
    })),
  ]
})
</script>
