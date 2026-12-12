<!--
  マイページ(/mypage 以下)の共通の枠。本人だけが見る。
  公開ページ(/users/:id)と同じ骨格で、左に各ページの中身、右上にプロフィールカード、右下にメニューを置く。
  スマホでは、カードとメニューを中身より上に積む。
  各ページは <NuxtPage> に入る(pages/mypage/*.vue)。
-->
<template>
  <CommonPageContainer class="flex flex-col gap-8 lg:flex-row-reverse lg:items-start">
    <aside class="flex flex-col gap-4 lg:w-72 lg:flex-none">
      <div v-if="loading && !profile" class="flex animate-pulse flex-col gap-3 border border-slate-200 bg-white p-4" role="status" aria-label="プロフィールを読み込んでいます">
        <div class="flex items-center gap-3">
          <div class="size-12 flex-none rounded-full bg-slate-200" />
          <div class="flex flex-1 flex-col gap-1.5">
            <div class="h-4 w-28 bg-slate-100" />
            <div class="h-3 w-20 bg-slate-100" />
          </div>
        </div>
        <div class="h-11 w-full bg-slate-100" />
        <div class="h-9 w-full bg-slate-100" />
      </div>

      <div v-else-if="loadError && !profile" class="flex flex-col items-center gap-3 border border-slate-200 bg-white p-6 text-center">
        <p class="text-sm text-red-600" role="alert">{{ loadError }}</p>
        <UButton variant="outline" @click="load">再読み込み</UButton>
      </div>

      <MypageMyCard v-else-if="profile" :profile="profile" @saved="applyUpdate" />

      <MypageSideNav :badges="{ bots: split.drafts.length }" />
    </aside>

    <div class="min-w-0 flex-1">
      <NuxtPage />
    </div>
  </CommonPageContainer>
</template>

<script setup lang="ts">
definePageMeta({
  middleware: 'auth',
})

const { profile, loading, loadError, load, applyUpdate } = useMyProfile()
// 自分のボットの一覧は、メニューの下書きの件数にも使うため、どのページを開いてもここで読む
const { split, load: loadBots } = useMyBots()

// 開くたびに読み直す(他の画面で購入・出品したあとも、所持コインや件数が新しい値になるように)
onMounted(() => {
  load()
  loadBots()
})
</script>
