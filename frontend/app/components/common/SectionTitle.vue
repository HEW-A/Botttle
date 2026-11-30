<!--
  セクションの見出し（h2）。
  size="sm" … 情報が詰まったカードの中の小見出し（商品詳細の「商品概要」など）
  size="md" … カード・パネルの中の見出し（既定）
  size="lg" … カードを使わずページに直接並べるセクションの見出し（メインページなど）
  見出しレベルを変えたいときは as で指定する
-->
<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    as?: 'h2' | 'h3'
    size?: 'sm' | 'md' | 'lg'
  }>(),
  {
    as: 'h2',
    size: 'md',
  },
)

const SIZE_CLASSES = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-2xl',
} as const

const sizeClass = computed(() => SIZE_CLASSES[props.size])
</script>

<template>
  <component :is="as" class="font-bold text-slate-900" :class="sizeClass">
    <slot />
  </component>
</template>
