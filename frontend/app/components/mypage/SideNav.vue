<!--
  マイページ右下のメニュー。今いるページは NuxtLink が aria-current="page" を付けるので、それで強調する。
  下書きの件数などのバッジは、badges に { bots: 2 } のように渡す。
  ログアウトは確認のモーダル(CommonLogoutConfirmModal)を開いてから行う。
-->
<template>
  <nav aria-label="マイページ" class="flex flex-col border border-slate-200 bg-white">
    <NuxtLink
      v-for="item in MYPAGE_NAV_ITEMS"
      :key="item.key"
      :to="item.to"
      class="flex min-h-12 items-center justify-between gap-3 border-l-4 border-transparent px-4 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-primary aria-[current=page]:border-primary aria-[current=page]:bg-primary-50 aria-[current=page]:font-bold aria-[current=page]:text-primary"
    >
      {{ item.label }}
      <span v-if="badges?.[item.key]" class="min-w-5 bg-slate-200 px-1.5 py-px text-center text-xs font-normal text-slate-700">
        {{ item.badgeLabel }} {{ badges[item.key] }}
      </span>
    </NuxtLink>

    <button
      type="button"
      class="flex min-h-12 items-center border-t border-slate-200 px-5 text-left text-sm text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-700"
      @click="logoutConfirmOpen = true"
    >
      ログアウト
    </button>

    <CommonLogoutConfirmModal v-model:open="logoutConfirmOpen" />
  </nav>
</template>

<script setup lang="ts">
type MypageNavKey = 'bots' | 'sales' | 'purchases' | 'favorites'

defineProps<{
  badges?: Partial<Record<MypageNavKey, number>>
}>()

const MYPAGE_NAV_ITEMS: { key: MypageNavKey; label: string; to: string; badgeLabel?: string }[] = [
  { key: 'bots', label: '自分のボット', to: '/mypage/bots', badgeLabel: '下書き' },
  { key: 'sales', label: '売上・出品履歴', to: '/mypage/sales' },
  { key: 'purchases', label: '購入履歴', to: '/mypage/purchases' },
  { key: 'favorites', label: 'お気に入り', to: '/mypage/favorites' },
]

// ログアウトは確認のモーダルを挟む(押し間違えてログアウトしないように)
const logoutConfirmOpen = ref(false)
</script>
