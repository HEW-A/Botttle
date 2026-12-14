<!--
  モーダル右上の角に付ける閉じるボタン(Windows のウィンドウの × と同じ考え方)。
  普段は灰色の × だけを出し、マウスを乗せたとき・キーボードで選んだときだけ赤い四角になる。
  押しても何も実行されず、閉じるだけ(確認のモーダルでは「キャンセル」と同じ)。
  閉じてはいけないモーダル(処理中など)には置かない。

  UModal の #close スロットに入れるときは、UModal が閉じる処理を付けるので、そのまま置けばよい。
  #content で中身を自作したモーダルでは、@click で閉じる。
-->
<template>
  <button
    type="button"
    :aria-label="label"
    class="absolute top-0 right-0 z-10 flex h-8 w-10 items-center justify-center text-slate-500 transition-colors hover:bg-red-600 hover:text-white focus-visible:bg-red-600 focus-visible:text-white focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
  >
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  </button>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ label?: string }>(), { label: '閉じる' })
</script>
