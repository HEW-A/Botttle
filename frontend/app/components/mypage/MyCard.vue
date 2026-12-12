<!--
  マイページ右上のプロフィールカード(本人だけが見る)。
  右の列(カード+メニュー)がノート PC の画面に収まるよう、アイコンと名前を横に並べて薄くしている。
  自己紹介はここには出さない(編集モーダルと公開ページで見られる)。
-->
<template>
  <section aria-labelledby="my-card-name" class="flex flex-col gap-3 border border-slate-200 bg-white p-4">
    <div class="flex items-center gap-3">
      <div class="flex size-12 flex-none items-center justify-center overflow-hidden rounded-full bg-primary-100">
        <img
          v-if="profile.profile_image_url"
          :src="profile.profile_image_url"
          :alt="`${profile.username}のプロフィール画像`"
          class="size-full object-cover"
        />
        <span v-else class="text-lg font-bold text-primary-700" aria-hidden="true">{{ initial }}</span>
      </div>

      <div class="flex min-w-0 flex-1 flex-col">
        <span id="my-card-name" class="truncate text-base font-bold text-slate-900">{{ profile.username }}</span>
        <span class="truncate text-xs text-slate-500">@{{ profile.user_id }}</span>
      </div>

      <UButton color="neutral" variant="ghost" square aria-label="プロフィールを編集" class="size-10 flex-none justify-center px-0 hover:text-primary" @click="editOpen = true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 20h9"></path>
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path>
        </svg>
      </UButton>
    </div>

    <dl class="grid grid-cols-3 border-t border-slate-200 pt-3">
      <div class="flex flex-col items-center">
        <dt class="text-xs text-slate-500">出品</dt>
        <dd class="text-base font-bold text-slate-900">{{ profile.stats.listed_count.toLocaleString('ja-JP') }}</dd>
      </div>
      <div class="flex flex-col items-center border-l border-slate-200">
        <dt class="text-xs text-slate-500">販売</dt>
        <dd class="text-base font-bold text-slate-900">{{ profile.stats.sold_count.toLocaleString('ja-JP') }}</dd>
      </div>
      <div class="flex flex-col items-center border-l border-slate-200">
        <dt class="text-xs text-slate-500">勝率</dt>
        <dd class="text-base font-bold text-primary">
          <template v-if="winRate !== null">{{ winRate }}<span class="text-xs">%</span></template>
          <template v-else>-</template>
        </dd>
      </div>
    </dl>

    <div v-if="profile.coin_balance !== undefined" class="flex items-baseline justify-between bg-slate-100 px-3 py-2">
      <span class="text-xs text-slate-600">所持コイン</span>
      <span class="text-base font-bold text-slate-900">
        {{ profile.coin_balance.toLocaleString('ja-JP') }}<span class="ml-1 text-xs font-normal text-slate-600">BC</span>
      </span>
    </div>

    <NuxtLink :to="`/users/${profile.user_id}`" class="inline-flex min-h-10 items-center justify-center gap-1 text-sm text-primary hover:underline">
      公開ページを見る
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
    </NuxtLink>

    <MypageProfileEditModal v-model:open="editOpen" :profile="profile" @saved="emit('saved', $event)" />
  </section>
</template>

<script setup lang="ts">
import type { UserProfile, UserProfileUpdateResult } from '../../../types/user'

const props = defineProps<{
  profile: UserProfile
}>()

const emit = defineEmits<{
  saved: [result: UserProfileUpdateResult]
}>()

const editOpen = ref(false)

const initial = computed(() => toUserInitial(props.profile.username))
const winRate = computed(() => formatWinRate(props.profile.stats.wins, props.profile.stats.losses))
</script>
