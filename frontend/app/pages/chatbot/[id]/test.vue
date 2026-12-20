<!--
  作成者のテストページ(/chatbot/[id]/test)。作ったボットに質問して、回答を確かめる。
  中身はチャット画面(/chat/[id])と同じ ChatScreen を、作成者だけが使える形(creator-only)で使う。
  会話は購入者のチャットと同じように保存され、会話一覧から開き直せる。開いている会話は ?c=<conversation_id> で持つ。
-->
<template>
  <ChatScreen :chatbot-id="chatbotId" creator-only />
</template>

<script setup lang="ts">
definePageMeta({
  layout: 'chat',
  middleware: 'auth',
})

const route = useRoute()
const chatbotId = computed(() => String(route.params.id))
</script>
