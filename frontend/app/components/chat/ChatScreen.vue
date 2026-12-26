<!--
  チャット画面の中身(ボットの情報・会話一覧のサイドバー・会話)。
  チャット画面(/chat/[id])と、作成者のテストページ(/chatbot/[id]/test)で使う。
  creator-only … 作成者だけが使える画面にする(テストページ用)。購入者が開いたら案内を出す
  開いている会話は URL の ?c=<conversation_id> で持つ(リロードや戻るボタンでも同じ会話を開くため)。
    ・一覧から選んだとき・「新しい会話」を押したときは、履歴に残す(戻るボタンで前の会話に戻れる)
    ・新しい会話で最初の回答が返ってきたときは、履歴を増やさずに c を書き換える
  ボットの情報は GET /api/bots/<id>/chat-info で取る(商品詳細のAPIは出品中のボットしか返さないため)。
  レイアウトは layouts/chat.vue(フッターなしで画面の高さいっぱい)で使う前提。
-->
<script setup lang="ts">
import type { ChatInfo, ConversationSummary } from '../../../types/chat'
import {
  chatErrorMessage,
  chatUnavailableReason,
  toConversationTitle,
  type ChatUnavailableReason,
} from '../../utils/chat'

const props = withDefaults(
  defineProps<{
    chatbotId: string
    creatorOnly?: boolean
  }>(),
  { creatorOnly: false },
)

const route = useRoute()
const router = useRouter()
const { fetchChatInfo, fetchConversations } = useBotChat()

const info = ref<ChatInfo | null>(null)
const loading = ref(true)
const unavailable = ref<ChatUnavailableReason | null>(null)

const conversations = ref<ConversationSummary[] | null>(null)
const conversationsLoading = ref(false)
const conversationsError = ref('')

// スマホで会話一覧を開いているか(広い画面では常に横に出す)
const sidebarOpen = ref(false)

// 作成者だけの画面を、作成者でない人(購入者)が開いた
const notCreator = computed(() => props.creatorOnly && info.value !== null && !info.value.is_creator)
const botInitial = computed(() => info.value?.bot_name?.trim().charAt(0) || 'B')

const conversationId = computed(() => (typeof route.query.c === 'string' && route.query.c !== '' ? route.query.c : null))

function openConversation(id: string | null, how: 'push' | 'replace') {
  if (id === conversationId.value) return
  const query = { ...route.query }
  if (id === null) delete query.c
  else query.c = id
  router[how]({ query })
}

function selectConversation(id: string) {
  sidebarOpen.value = false
  openConversation(id, 'push')
}

function startNewConversation() {
  sidebarOpen.value = false
  openConversation(null, 'push')
}

// 新しい会話ができたら、一覧を読み直さずに先頭に足す(タイトルの作り方はバックエンドと同じ)
function addStartedConversation({ conversationId: id, question }: { conversationId: string; question: string }) {
  if (!conversations.value || conversations.value.some((c) => c.conversation_id === id)) return
  conversations.value = [
    { conversation_id: id, created_at: new Date().toISOString(), title: toConversationTitle(question) },
    ...conversations.value,
  ]
}

async function loadConversations() {
  conversationsLoading.value = true
  conversationsError.value = ''
  try {
    conversations.value = await fetchConversations(props.chatbotId)
  } catch (error) {
    conversationsError.value = chatErrorMessage(error)
  } finally {
    conversationsLoading.value = false
  }
}

async function loadInfo() {
  loading.value = true
  unavailable.value = null
  try {
    info.value = await fetchChatInfo(props.chatbotId)
  } catch (error) {
    // 401 は useBotChat がログイン画面へ移すので、ここでは何も出さない
    unavailable.value = chatUnavailableReason(error)
  } finally {
    loading.value = false
  }
  if (info.value && !notCreator.value) loadConversations()
}

// スマホの会話一覧は Esc でも閉じる
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') sidebarOpen.value = false
}

// 購入済み・作成者かどうかは Cookie のログイン情報で判定されるため、ブラウザ側で取得する
onMounted(() => {
  loadInfo()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

useHead({
  title: () => {
    if (!info.value) return props.creatorOnly ? 'チャットボットをテスト | botttle' : 'チャット | botttle'
    return props.creatorOnly ? `${info.value.bot_name}をテスト | botttle` : `${info.value.bot_name}とのチャット | botttle`
  },
})
</script>

<template>
  <!-- ボットの情報を読み込み中 -->
  <div v-if="loading" class="flex flex-1 items-center justify-center">
    <p class="text-sm text-slate-500" role="status">読み込んでいます…</p>
  </div>

  <!-- 開けないとき(見つからない・使えない・読み込みに失敗した) -->
  <CommonPageContainer v-else-if="unavailable || notCreator || !info" size="narrow">
    <UCard :ui="{ body: 'flex flex-col items-center gap-2 px-6 py-14 text-center sm:px-6 sm:py-14' }">
      <template v-if="notCreator">
        <h1 class="text-lg font-bold text-slate-900">テストできるのは作成者だけです</h1>
        <p class="mb-4 text-sm text-slate-500">購入したチャットボットは、チャット画面で利用できます。</p>
        <UButton variant="ghost" :to="`/chat/${chatbotId}`">チャット画面を開く</UButton>
      </template>
      <template v-else-if="unavailable === 'forbidden'">
        <h1 class="text-lg font-bold text-slate-900">このチャットボットはまだ利用できません</h1>
        <p class="mb-4 text-sm text-slate-500">
          {{ creatorOnly ? 'テストできるのは作成者だけです。' : '購入したチャットボットだけ利用できます。' }}
        </p>
        <UButton variant="ghost" :to="`/chatbot/${chatbotId}`">商品ページを見る</UButton>
      </template>
      <template v-else-if="unavailable === 'not-found'">
        <h1 class="text-lg font-bold text-slate-900">チャットボットが見つかりません</h1>
        <p class="mb-4 text-sm text-slate-500">URLが間違っている可能性があります。</p>
        <UButton variant="ghost" :to="creatorOnly ? '/mypage/bots' : '/mypage/purchases'">
          {{ creatorOnly ? '自分のボットに戻る' : '購入履歴に戻る' }}
        </UButton>
      </template>
      <template v-else>
        <h1 class="text-lg font-bold text-slate-900">チャットボットを読み込めませんでした</h1>
        <p class="mb-4 text-sm text-slate-500">時間をおいて再度お試しください。</p>
        <UButton variant="ghost" @click="loadInfo">再読み込み</UButton>
      </template>
    </UCard>
  </CommonPageContainer>

  <div v-else class="mx-auto flex min-h-0 w-full max-w-7xl flex-1 border-slate-200 bg-white md:border-x">
    <!-- 会話一覧(広い画面では常に左に出す) -->
    <aside class="hidden w-64 flex-none flex-col border-r border-slate-200 md:flex">
      <ChatConversationList
        :conversations="conversations"
        :active-id="conversationId"
        :loading="conversationsLoading"
        :error="conversationsError"
        @select="selectConversation"
        @new="startNewConversation"
        @retry="loadConversations"
      />
    </aside>

    <!-- 会話一覧(スマホでは、ボタンで左から開く) -->
    <div v-if="sidebarOpen" class="fixed inset-0 z-50 md:hidden">
      <div class="absolute inset-0 bg-slate-900/40" aria-hidden="true" @click="sidebarOpen = false" />
      <aside
        id="chat-conversation-drawer"
        class="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-label="会話の一覧"
      >
        <div class="flex items-center justify-between border-b border-slate-200 px-4 py-2">
          <span class="text-sm font-bold text-slate-900">会話の一覧</span>
          <UButton variant="ghost" color="neutral" size="sm" @click="sidebarOpen = false">閉じる</UButton>
        </div>
        <ChatConversationList
          :conversations="conversations"
          :active-id="conversationId"
          :loading="conversationsLoading"
          :error="conversationsError"
          @select="selectConversation"
          @new="startNewConversation"
          @retry="loadConversations"
        />
      </aside>
    </div>

    <section class="flex min-w-0 flex-1 flex-col">
      <div class="flex items-center gap-3 border-b border-slate-200 px-4 py-3 md:px-6">
        <UButton
          class="flex-none md:hidden"
          variant="outline"
          color="neutral"
          size="sm"
          aria-controls="chat-conversation-drawer"
          :aria-expanded="sidebarOpen"
          @click="sidebarOpen = true"
        >
          会話一覧
        </UButton>
        <div class="flex size-10 flex-none items-center justify-center overflow-hidden bg-primary-100 text-sm font-bold text-primary-700">
          <ProductThumbnail :src="info.thumbnail_url" alt="" loading="eager">
            <span aria-hidden="true">{{ botInitial }}</span>
          </ProductThumbnail>
        </div>
        <h1 class="min-w-0 truncate text-base font-bold text-slate-900">{{ info.bot_name }}</h1>
        <UBadge v-if="creatorOnly" variant="subtle" class="flex-none">テスト</UBadge>
      </div>

      <ChatRoom
        class="bg-slate-50"
        :conversation-id="conversationId"
        :chatbot-id="info.chatbot_id"
        :bot-name="info.bot_name"
        :avatar="botInitial"
        @update:conversation-id="(id) => openConversation(id, 'replace')"
        @conversation-started="addStartedConversation"
      />
    </section>
  </div>
</template>
