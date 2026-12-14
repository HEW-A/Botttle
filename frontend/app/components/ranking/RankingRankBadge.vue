<!-- 順位のラベル（カードのサムネイルの左上に重ねる）。1位は金・2位は銀・3位は銅。4位以下は表示しない -->
<script setup lang="ts">
const props = defineProps<{
  rank: number
}>()

// 白い文字とのコントラストが 4.5:1 以上になる色にしている
const MEDAL_CLASSES: Record<number, string> = {
  1: 'bg-amber-700 text-white',
  2: 'bg-slate-600 text-white',
  3: 'bg-orange-800 text-white',
}

const medalClass = computed(() => MEDAL_CLASSES[props.rank] ?? null)
</script>

<template>
  <span v-if="medalClass" class="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold" :class="medalClass">
    <svg v-if="rank === 1" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5z" />
    </svg>
    {{ rank }}位
  </span>
</template>
