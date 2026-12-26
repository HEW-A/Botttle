<!--
  チャット画面(/chat/[id])。ボットの作成者と購入者が使える。
  中身(ボットの情報・会話一覧・会話)は ChatScreen にまとめてある(作成者のテストページと共通)。
  開いている会話は ?c=<conversation_id> で持つ。
-->
<template>
  <ChatScreen :chatbot-id="chatbotId" />
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'chat',
  middleware: 'auth',
})

const route = useRoute()
const chatbotId = computed(() => String(route.params.id))
</script>
