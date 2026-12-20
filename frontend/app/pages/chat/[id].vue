<!--
  チャット画面(/chat/[id])。ボットの作成者と購入者が使える。
  上部にボットの名前とサムネイル、その下に会話(ChatRoom)を出す。
  ボットの情報は GET /api/bots/<id>/chat-info で取る(商品詳細のAPIは出品中のボットしか返さないため)。
-->
<template>
  <!-- ボットの情報を読み込み中 -->
  <div v-if="loading" class="flex flex-1 items-center justify-center">
    <p class="text-sm text-slate-500" role="status">読み込んでいます…</p>
  </div>

  <!-- 開けないとき(見つからない・購入していない・読み込みに失敗した) -->
  <CommonPageContainer v-else-if="unavailable || !info" size="narrow">
    <UCard :ui="{ body: 'flex flex-col items-center gap-2 px-6 py-14 text-center sm:px-6 sm:py-14' }">
      <template v-if="unavailable === 'forbidden'">
        <h1 class="text-lg font-bold text-slate-900">このチャットボットはまだ利用できません</h1>
        <p class="mb-4 text-sm text-slate-500">購入したチャットボットだけ利用できます。</p>
        <UButton variant="ghost" :to="`/chatbot/${chatbotId}`">商品ページを見る</UButton>
      </template>
      <template v-else-if="unavailable === 'not-found'">
        <h1 class="text-lg font-bold text-slate-900">チャットボットが見つかりません</h1>
        <p class="mb-4 text-sm text-slate-500">URLが間違っている可能性があります。</p>
        <UButton variant="ghost" to="/mypage/purchases">購入履歴に戻る</UButton>
      </template>
      <template v-else>
        <h1 class="text-lg font-bold text-slate-900">チャットボットを読み込めませんでした</h1>
        <p class="mb-4 text-sm text-slate-500">時間をおいて再度お試しください。</p>
        <UButton variant="ghost" @click="loadInfo">再読み込み</UButton>
      </template>
    </UCard>
  </CommonPageContainer>

  <div v-else class="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col border-x border-slate-200 bg-white">
    <div class="flex items-center gap-3 border-b border-slate-200 px-4 py-3 md:px-6">
      <div class="flex size-10 flex-none items-center justify-center overflow-hidden bg-primary-100 text-sm font-bold text-primary-700">
        <ProductThumbnail :src="info.thumbnail_url" alt="" loading="eager">
          <span aria-hidden="true">{{ botInitial }}</span>
        </ProductThumbnail>
      </div>
      <h1 class="min-w-0 truncate text-base font-bold text-slate-900">{{ info.bot_name }}</h1>
    </div>

    <ChatRoom
      v-model:conversation-id="conversationId"
      class="bg-slate-50"
      :chatbot-id="info.chatbot_id"
      :bot-name="info.bot_name"
      :avatar="botInitial"
    />
  </div>
</template>

<script setup lang="ts">
import type { ChatInfo } from '../../../types/chat'
import { chatUnavailableReason, type ChatUnavailableReason } from '../../utils/chat'

definePageMeta({
  layout: 'chat',
  middleware: 'auth',
})

const route = useRoute()
const chatbotId = computed(() => String(route.params.id))

const { fetchChatInfo } = useBotChat()

const info = ref<ChatInfo | null>(null)
const loading = ref(true)
const unavailable = ref<ChatUnavailableReason | null>(null)
// 表示している会話。最初は新しい会話(サイドバーで過去の会話を選べるようにするのは別の作業)
const conversationId = ref<string | null>(null)

const botInitial = computed(() => info.value?.bot_name?.trim().charAt(0) || 'B')

useHead({
  title: () => (info.value ? `${info.value.bot_name}とのチャット | botttle` : 'チャット | botttle'),
})

async function loadInfo() {
  loading.value = true
  unavailable.value = null
  try {
    info.value = await fetchChatInfo(chatbotId.value)
  } catch (error) {
    // 401 は useBotChat がログイン画面へ移すので、ここでは何も出さない
    unavailable.value = chatUnavailableReason(error)
  } finally {
    loading.value = false
  }
}

// 購入済みかどうかは Cookie のログイン情報で判定されるため、ブラウザ側で取得する
onMounted(loadInfo)
</script>
