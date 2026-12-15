<!--
  ユーザーの公開ページ(/users/:id)。誰が見ても同じ内容を出す。
  左に出品中のボット、右にプロフィールのカード(マイページと同じ骨格)。
  本人が見ているときだけ、上に「マイページへ」の帯を出す。編集や所持コインなど本人用のものはマイページ(/mypage)にある。
-->
<template>
  <div>
    <div v-if="profile?.is_self" class="border-b border-primary-200 bg-primary-50">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 md:px-8">
        <span class="text-sm text-primary-900">これは他のユーザーから見たあなたのページです</span>
        <UButton to="/mypage" variant="outline" size="sm">マイページへ</UButton>
      </div>
    </div>

    <CommonPageContainer>
      <div v-if="loading" class="py-16 text-center text-sm text-slate-500" role="status">
        プロフィールを読み込んでいます…
      </div>

      <div v-else-if="loadError" class="py-16 text-center">
        <p class="text-sm text-red-600" role="alert">{{ loadError }}</p>
        <UButton class="mt-4" variant="outline" @click="loadAll">再読み込み</UButton>
      </div>

      <div v-else-if="profile" class="flex flex-col gap-8 lg:flex-row-reverse lg:items-start">
        <aside class="flex flex-col items-center gap-4 border border-slate-200 bg-white px-6 py-7 lg:w-72 lg:flex-none">
          <div class="flex size-28 items-center justify-center overflow-hidden rounded-full bg-primary-100">
            <img
              v-if="profile.profile_image_url"
              :src="profile.profile_image_url"
              :alt="`${profile.username}のプロフィール画像`"
              class="size-full object-cover"
            />
            <span v-else class="text-4xl font-bold text-primary-700" aria-hidden="true">{{ initial }}</span>
          </div>

          <div class="flex flex-col items-center gap-1 text-center">
            <h1 class="text-xl font-bold break-all text-slate-900">{{ profile.username }}</h1>
            <span class="text-xs text-slate-500">@{{ profile.user_id }}</span>
          </div>

          <p
            class="self-stretch text-sm leading-loose whitespace-pre-wrap"
            :class="profile.developer_profile ? 'text-slate-700' : 'text-slate-500'"
          >{{ profile.developer_profile || '自己紹介はまだ登録されていません。' }}</p>

          <dl class="grid grid-cols-2 self-stretch border-t border-slate-200 pt-4">
            <div class="flex flex-col items-center gap-0.5">
              <dt class="text-xs text-slate-500">出品</dt>
              <dd class="text-lg font-bold text-slate-900">{{ profile.stats.listed_count.toLocaleString('ja-JP') }}</dd>
            </div>
            <div class="flex flex-col items-center gap-0.5 border-l border-slate-200">
              <dt class="text-xs text-slate-500">販売</dt>
              <dd class="text-lg font-bold text-slate-900">{{ profile.stats.sold_count.toLocaleString('ja-JP') }}</dd>
            </div>
          </dl>

          <section aria-labelledby="arena-stats-title" class="flex flex-col gap-2 self-stretch border border-slate-200 bg-slate-50 px-3.5 py-3">
            <h2 id="arena-stats-title" class="text-xs font-bold text-slate-600">BotArena 戦績</h2>
            <div class="flex items-baseline justify-between gap-2 text-sm text-slate-900">
              <span>{{ profile.stats.wins.toLocaleString('ja-JP') }} 勝 {{ profile.stats.losses.toLocaleString('ja-JP') }} 敗</span>
              <span class="text-base font-bold text-primary">
                <template v-if="winRate !== null">勝率 {{ winRate }}%</template>
                <template v-else>対戦なし</template>
              </span>
            </div>
          </section>

          <span v-if="memberSince" class="text-xs text-slate-500">{{ memberSince }}</span>
        </aside>

        <section aria-labelledby="listed-bots-title" class="flex min-w-0 flex-1 flex-col gap-4">
          <div class="flex items-baseline justify-between gap-3">
            <h2 id="listed-bots-title" class="text-lg font-bold text-slate-900">出品中のボット</h2>
            <span class="text-xs text-slate-500">更新が新しい順</span>
          </div>
          <ProductCardGrid
            :products="listedProducts"
            :status="botsStatus"
            :error="botsError"
            :columns="3"
            :skeleton-count="3"
            empty-text="出品中のボットはありません。"
          />
        </section>
      </div>
    </CommonPageContainer>
  </div>
</template>

<script setup lang="ts">
import type { CreatedBotsResponse } from '../../../../types/createdBot'
import type { UserProfile } from '../../../../types/user'

const USER_ID_FORMAT_RE = /^[A-Za-z0-9][A-Za-z0-9_]{2,19}$/

const route = useRoute()
const config = useRuntimeConfig()

const userIdParam = computed(() => String(route.params.user_id))

if (!USER_ID_FORMAT_RE.test(userIdParam.value)) {
  throw createError({ statusCode: 404, statusMessage: 'ユーザーが見つかりません' })
}

const profile = ref<UserProfile | null>(null)
const loading = ref(true)
const loadError = ref('')

const botsData = ref<CreatedBotsResponse | null>(null)
const botsStatus = ref<'pending' | 'success' | 'error'>('pending')
const botsError = ref<unknown>(null)

useHead(() => ({
  title: profile.value ? `${profile.value.username} | botttle` : 'ユーザープロフィール | botttle',
}))

const initial = computed(() => toUserInitial(profile.value?.username))
const memberSince = computed(() => (profile.value ? formatMemberSince(profile.value.created_at) : ''))
const winRate = computed(() => (profile.value ? formatWinRate(profile.value.stats.wins, profile.value.stats.losses) : null))

// 本人が見ているときは API が下書きも返すため、出品中だけにする(他の人と同じ見え方にそろえる)
const listedProducts = computed(() => {
  if (!botsData.value) return null
  return splitCreatedBots(botsData.value.bots).listed.map((bot) => createdBotToProduct(bot, botsData.value?.username ?? ''))
})

function statusCodeOf(error: unknown): number | undefined {
  const e = error as { statusCode?: number; status?: number } | null
  return e?.statusCode ?? e?.status
}

async function loadProfile() {
  loading.value = true
  loadError.value = ''
  profile.value = null
  try {
    // 本人かどうかは Cookie のログイン情報で判定されるため、ブラウザ側で取得する
    profile.value = await $fetch<UserProfile>(`/api/users/${userIdParam.value}`, {
      baseURL: config.public.apiBase,
      credentials: 'include',
    })
  } catch (error) {
    if (statusCodeOf(error) === 404) {
      showError({ statusCode: 404, statusMessage: 'ユーザーが見つかりません' })
      return
    }
    const message = (error as { data?: { error?: string } } | null)?.data?.error
    loadError.value = message || 'プロフィールの読み込みに失敗しました。'
  } finally {
    loading.value = false
  }
}

async function loadBots() {
  botsStatus.value = 'pending'
  botsError.value = null
  botsData.value = null
  try {
    botsData.value = await $fetch<CreatedBotsResponse>(`/api/users/${userIdParam.value}/bots`, {
      baseURL: config.public.apiBase,
      credentials: 'include',
    })
    botsStatus.value = 'success'
  } catch (error) {
    botsError.value = error
    botsStatus.value = 'error'
  }
}

function loadAll() {
  loadProfile()
  loadBots()
}

onMounted(loadAll)

watch(userIdParam, (value) => {
  if (!USER_ID_FORMAT_RE.test(value)) {
    showError({ statusCode: 404, statusMessage: 'ユーザーが見つかりません' })
    return
  }
  loadAll()
})
</script>
