<template>
  <CommonPageContainer>
    <!-- 読み込み中 -->
    <div v-if="loading" class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-label="作成したボットを読み込んでいます">
      <div v-for="n in 4" :key="n" class="animate-pulse border border-slate-200 bg-white">
        <div class="aspect-[4/3] bg-slate-200" />
        <div class="flex flex-col gap-2 p-3.5">
          <div class="h-5 w-20 bg-slate-100" />
          <div class="h-5 w-full bg-slate-100" />
          <div class="h-6 w-24 bg-slate-100" />
        </div>
      </div>
    </div>

    <!-- 取得失敗 -->
    <UCard v-else-if="loadError" :ui="{ body: 'flex flex-col items-center gap-4 px-8 py-16 text-center sm:px-8 sm:py-16' }">
      <p class="text-sm text-red-600" role="alert">{{ loadError }}</p>
      <UButton variant="outline" @click="loadBots">再読み込み</UButton>
    </UCard>

    <!-- 本人：出品中と下書きをタブで切り替える -->
    <template v-else-if="data?.is_self">
      <CommonPageHeader title="作成したボット" description="出品中のボットと、まだ出品していない下書きを管理できます。">
        <template #actions>
          <UButton to="/chatbot/creation">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14"></path>
            </svg>
            新しくボットを作る
          </UButton>
        </template>
      </CommonPageHeader>

      <div class="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200">
        <!-- 見た目はログイン画面のタブと揃えている -->
        <div role="tablist" aria-label="ボットの状態" class="flex" @keydown="handleTabKeydown">
          <button
            v-for="tab in tabs"
            :id="`created-tab-${tab.key}`"
            :key="tab.key"
            :ref="(el) => setTabRef(tab.key, el)"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.key"
            aria-controls="created-tabpanel"
            :tabindex="activeTab === tab.key ? 0 : -1"
            class="-mb-px flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-bold tracking-wide transition-colors"
            :class="activeTab === tab.key ? 'border-primary text-primary' : 'border-transparent text-slate-500 hover:text-slate-700'"
            @click="selectTab(tab.key)"
          >
            {{ tab.label }}
            <span
              class="min-w-5 px-1.5 py-px text-xs"
              :class="activeTab === tab.key ? 'bg-primary text-white' : 'bg-slate-200 text-slate-700'"
            >{{ tab.count }}</span>
          </button>
        </div>
        <span class="pb-3 text-xs text-slate-500">更新が新しい順</span>
      </div>

      <div id="created-tabpanel" role="tabpanel" :aria-labelledby="`created-tab-${activeTab}`">
        <div v-if="activeBots.length > 0" class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <ProductCreatedBotCard v-for="bot in activeBots" :key="bot.chatbot_id" :bot="bot" />
        </div>

        <!-- 出品中が0件 -->
        <UCard v-else-if="activeTab === 'listed'" :ui="{ body: 'flex flex-col items-center gap-3 px-6 py-14 text-center sm:px-6 sm:py-14' }">
          <svg class="text-slate-400" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path>
            <path d="M7 7h.01"></path>
          </svg>
          <p class="text-base font-bold text-slate-900">まだ出品しているボットはありません</p>
          <template v-if="drafts.length > 0">
            <p class="text-sm text-slate-500">下書きが{{ drafts.length }}件あります。内容を確認して出品しましょう。</p>
            <UButton variant="outline" class="mt-2" @click="selectTab('draft')">下書きを見る</UButton>
          </template>
          <template v-else>
            <p class="text-sm text-slate-500">ボットを作成して、マーケットに出品しましょう。</p>
            <UButton to="/chatbot/creation" class="mt-2">ボットを作る</UButton>
          </template>
        </UCard>

        <!-- 下書きが0件 -->
        <UCard v-else :ui="{ body: 'flex flex-col items-center gap-3 px-6 py-14 text-center sm:px-6 sm:py-14' }">
          <svg class="text-slate-400" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 3H6v18h12V7z"></path>
            <path d="M14 3v4h4"></path>
            <path d="M9 13h6M9 17h4"></path>
          </svg>
          <p class="text-base font-bold text-slate-900">下書きはありません</p>
          <p class="text-sm text-slate-500">作成したボットのうち、まだ出品していないものがここに表示されます。</p>
          <UButton to="/chatbot/creation" class="mt-2">ボットを作る</UButton>
        </UCard>
      </div>
    </template>

    <!-- 他の人：出品中のボットだけを商品カードで並べる -->
    <template v-else-if="data">
      <CommonPageHeader
        :title="`${data.username}さんが出品中のボット`"
        :description="listed.length > 0 ? `${listed.length}件のボットを出品しています。` : undefined"
      >
        <template #actions>
          <UButton variant="outline" :to="`/users/${userIdParam}`">プロフィールへ戻る</UButton>
        </template>
      </CommonPageHeader>

      <ProductCardGrid :products="publicProducts" status="success" empty-text="出品中のボットはありません。" />
    </template>
  </CommonPageContainer>
</template>

<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue'
import type { CreatedBotsResponse, CreatedBotsTab } from '../../../../../types/createdBot'

const USER_ID_FORMAT_RE = /^[A-Za-z0-9][A-Za-z0-9_]{2,19}$/

const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()

const userIdParam = computed(() => String(route.params.user_id))

if (!USER_ID_FORMAT_RE.test(userIdParam.value)) {
  throw createError({ statusCode: 404, statusMessage: 'ユーザーが見つかりません' })
}

const data = ref<CreatedBotsResponse | null>(null)
const loading = ref(true)
const loadError = ref('')

useHead(() => ({
  title: data.value && !data.value.is_self
    ? `${data.value.username}さんが出品中のボット | botttle`
    : '作成したボット | botttle',
}))

const split = computed(() => splitCreatedBots(data.value?.bots ?? []))
const listed = computed(() => split.value.listed)
const drafts = computed(() => split.value.drafts)

// ?tab=draft でタブを指定できる。指定が無ければ出品中(出品中が0件で下書きがあるときは下書き)
const activeTab = computed(() =>
  resolveCreatedBotsTab(route.query.tab, { listed: listed.value.length, drafts: drafts.value.length }),
)
const activeBots = computed(() => (activeTab.value === 'listed' ? listed.value : drafts.value))

const tabs = computed(() => [
  { key: 'listed' as const, label: '出品中', count: listed.value.length },
  { key: 'draft' as const, label: '下書き', count: drafts.value.length },
])

const publicProducts = computed(() => listed.value.map((bot) => createdBotToProduct(bot, data.value?.username ?? '')))

const tabRefs: Partial<Record<CreatedBotsTab, HTMLElement>> = {}

function setTabRef(key: CreatedBotsTab, el: Element | ComponentPublicInstance | null) {
  if (el instanceof HTMLElement) tabRefs[key] = el
}

function selectTab(tab: CreatedBotsTab) {
  if (route.query.tab === tab) return
  router.replace({ query: { ...route.query, tab } })
}

// タブの間は左右の矢印キーで移動できるようにする
function handleTabKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  const next: CreatedBotsTab = activeTab.value === 'listed' ? 'draft' : 'listed'
  selectTab(next)
  tabRefs[next]?.focus()
}

function statusCodeOf(error: unknown): number | undefined {
  const e = error as { statusCode?: number; status?: number } | null
  return e?.statusCode ?? e?.status
}

async function loadBots() {
  loading.value = true
  loadError.value = ''
  data.value = null
  try {
    // 本人かどうかは Cookie のログイン情報で判定されるため、ブラウザ側で取得する
    data.value = await $fetch<CreatedBotsResponse>(`/api/users/${userIdParam.value}/bots`, {
      baseURL: config.public.apiBase,
      credentials: 'include',
    })
  } catch (error) {
    if (statusCodeOf(error) === 404) {
      showError({ statusCode: 404, statusMessage: 'ユーザーが見つかりません' })
      return
    }
    const message = (error as { data?: { error?: string } } | null)?.data?.error
    loadError.value = message || '作成したボットの読み込みに失敗しました。'
  } finally {
    loading.value = false
  }
}

onMounted(loadBots)

watch(userIdParam, (value) => {
  if (!USER_ID_FORMAT_RE.test(value)) {
    showError({ statusCode: 404, statusMessage: 'ユーザーが見つかりません' })
    return
  }
  loadBots()
})
</script>
