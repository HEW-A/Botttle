<!--
  マイページ右上のプロフィールカード(本人だけが見る)。
  公開ページのカードと同じ並びに、所持コインと「プロフィールを編集」を足している。
  自己紹介は 3 行で切る(全文は公開ページで見られる)。
-->
<template>
  <section aria-labelledby="my-card-name" class="flex flex-col items-center gap-3.5 border border-slate-200 bg-white p-6">
    <div class="flex size-24 items-center justify-center overflow-hidden rounded-full bg-primary-100">
      <img
        v-if="profile.profile_image_url"
        :src="profile.profile_image_url"
        :alt="`${profile.username}のプロフィール画像`"
        class="size-full object-cover"
      />
      <span v-else class="text-4xl font-bold text-primary-700" aria-hidden="true">{{ initial }}</span>
    </div>

    <div class="flex flex-col items-center gap-1 text-center">
      <span id="my-card-name" class="text-lg font-bold break-all text-slate-900">{{ profile.username }}</span>
      <span class="text-xs text-slate-500">@{{ profile.user_id }}</span>
    </div>

    <p
      class="line-clamp-3 self-stretch text-sm leading-relaxed whitespace-pre-wrap"
      :class="profile.developer_profile ? 'text-slate-700' : 'text-slate-500'"
    >{{ profile.developer_profile || '自己紹介はまだ登録されていません。' }}</p>

    <dl class="grid grid-cols-3 self-stretch border-t border-slate-200 pt-3.5">
      <div class="flex flex-col items-center gap-0.5">
        <dt class="text-xs text-slate-500">出品</dt>
        <dd class="text-lg font-bold text-slate-900">{{ profile.stats.listed_count.toLocaleString('ja-JP') }}</dd>
      </div>
      <div class="flex flex-col items-center gap-0.5 border-l border-slate-200">
        <dt class="text-xs text-slate-500">販売</dt>
        <dd class="text-lg font-bold text-slate-900">{{ profile.stats.sold_count.toLocaleString('ja-JP') }}</dd>
      </div>
      <div class="flex flex-col items-center gap-0.5 border-l border-slate-200">
        <dt class="text-xs text-slate-500">勝率</dt>
        <dd class="text-lg font-bold text-primary">
          <template v-if="winRate !== null">{{ winRate }}<span class="text-sm">%</span></template>
          <template v-else>-</template>
        </dd>
      </div>
    </dl>

    <div v-if="profile.coin_balance !== undefined" class="flex items-baseline justify-between self-stretch bg-slate-100 px-3.5 py-2.5">
      <span class="text-xs text-slate-600">所持コイン</span>
      <span class="text-lg font-bold text-slate-900">
        {{ profile.coin_balance.toLocaleString('ja-JP') }}<span class="ml-1 text-xs font-normal text-slate-600">BC</span>
      </span>
    </div>

    <div class="flex flex-col gap-1 self-stretch">
      <UButton variant="outline" block class="min-h-11 justify-center" @click="editOpen = true">プロフィールを編集</UButton>
      <UButton variant="link" block class="min-h-11 justify-center" :to="`/users/${profile.user_id}`">
        公開ページを見る
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
      </UButton>
    </div>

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
