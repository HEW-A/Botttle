<!--
  RAG チャットの会話部分(メッセージの一覧と入力欄)。チャット画面(/chat/[id])と作成者のテストページで使う。
  v-model:conversation-id … 表示している会話のID。null なら新しい会話(最初の質問を送ると会話ができる)
    ・親が別の会話のIDに変えたら、その会話のメッセージを読み込む
    ・新しい会話で最初の回答が返ってきたら、できた会話のIDに書き換える(このときは読み込み直さない)
  conversation-started … 新しい会話ができたときに、その会話のIDと最初の質問を知らせる(会話一覧に足すため)
  出典は、送ったその場の回答にだけ出る(保存済みの履歴には出典が残っていないため)。
  高さは親で決める(親を flex の縦並びにし、この部品は残りの高さいっぱいに広がる)。
-->
<script setup lang="ts">
import type { ChatMessage } from '../../../types/chat'
import {
  answerToChatMessage,
  chatErrorMessage,
  formatSourceLabel,
  MAX_QUESTION_CHARS,
  normalizeQuestion,
  toChatMessage,
} from '../../utils/chat'

const props = withDefaults(
  defineProps<{
    chatbotId: string
    botName: string
    /** ボットの吹き出しの横に出すアイコンの文字 */
    avatar?: string
  }>(),
  { avatar: undefined },
)

const conversationId = defineModel<string | null>('conversationId', { default: null })

const emit = defineEmits<{
  'conversation-started': [payload: { conversationId: string; question: string }]
}>()

const { fetchMessages, ask } = useBotChat()
const { showError } = useAppToast()

const messages = ref<ChatMessage[]>([])
const loadingMessages = ref(false)
const loadError = ref('')
const inputText = ref('')
// 新しい会話で、最初の回答を待っている
const sendingNew = ref(false)
// 回答待ちの質問(会話IDごと)。別の会話へ移って戻ってきたときに、質問と入力中の表示を出し直すために使う
const pendingQuestions = reactive(new Map<string, ChatMessage>())
// 別の会話を見ている間に送れなかった質問(会話IDごと。新しい会話は null)。戻ってきたときにエラーを出して入力欄に戻す
const unsentQuestions = new Map<string | null, { question: string; error: string }>()

// 画面の中だけで使うメッセージのID(送信中の質問・回答は、まだDBのIDが無いため)
let localId = 0
const nextLocalId = () => `local-${++localId}`

// 読み込みや送信を始めるたびに進め、会話を切り替えたあとに届いた古い結果で上書きしないようにする
let seq = 0
// 自分で作った会話のID(v-model を書き換えたときに、読み込み直さないために使う)
const startedId = ref<string | null>(null)

// 表示している会話のID(親の v-model の書き換えが届く前は、自分で作った会話のID)
const shownId = computed(() => conversationId.value ?? startedId.value)
const sending = computed(() => (shownId.value === null ? sendingNew.value : pendingQuestions.has(shownId.value)))

const questionLength = computed(() => inputText.value.length)
// 上限が近づいたら、残りの文字数を出す
const showCounter = computed(() => questionLength.value > MAX_QUESTION_CHARS * 0.9)
// 入力欄は maxlength で止まるが、送れなかった質問を戻したときは上限を超えることがある
const overLimit = computed(() => questionLength.value > MAX_QUESTION_CHARS)
const canSend = computed(
  () => !sending.value && !loadingMessages.value && !overLimit.value && normalizeQuestion(inputText.value) !== null,
)

async function loadMessages(id: string) {
  const mySeq = ++seq
  messages.value = []
  loadError.value = ''
  loadingMessages.value = true
  try {
    const result = await fetchMessages(props.chatbotId, id)
    if (mySeq !== seq) return
    messages.value = result.map(toChatMessage)
    // 回答待ちの質問は、回答と一緒に保存されるのでまだ履歴に無い。後ろに足して待っている様子を出す
    const pending = pendingQuestions.get(id)
    if (pending) messages.value.push(pending)
    restoreUnsentQuestion(id)
  } catch (error) {
    if (mySeq !== seq) return
    loadError.value = chatErrorMessage(error)
  } finally {
    if (mySeq === seq) loadingMessages.value = false
  }
}

// 別の会話を見ている間に送れなかった質問があれば、エラーを出して入力欄に戻す
function restoreUnsentQuestion(id: string | null) {
  const unsent = unsentQuestions.get(id)
  if (!unsent) return
  unsentQuestions.delete(id)
  restoreQuestion(unsent.question)
  showError(unsent.error)
}

// 送れなかった質問を入力欄に戻す。回答待ちの間に次の質問を書き始めていたら、その前に足して両方残す
function restoreQuestion(question: string) {
  inputText.value = inputText.value.trim() === '' ? question : `${question}\n${inputText.value}`
}

watch(
  conversationId,
  (id) => {
    if (id !== null && id === startedId.value) return
    startedId.value = null
    // 切り替える前の新しい会話の送信は、結果を画面に出さない(できた会話は conversation-started で一覧に足す)
    // (すでにある会話の送信は pendingQuestions に残し、戻ってきたときに続きを出す)
    sendingNew.value = false
    if (id === null) {
      ++seq
      messages.value = []
      loadError.value = ''
      loadingMessages.value = false
      restoreUnsentQuestion(null)
      return
    }
    loadMessages(id)
  },
  { immediate: true },
)

async function send() {
  const question = normalizeQuestion(inputText.value)
  if (question === null || !canSend.value) return

  // 親が v-model を URL などにつないでいると、書き換えが届くまで少し遅れる。
  // その間に次の質問を送っても同じ会話の続きになるように、自分で作った会話のIDも使う
  const currentId = shownId.value

  const mySeq = ++seq
  const userMessage: ChatMessage = { id: nextLocalId(), sender: 'user', text: question }
  messages.value.push(userMessage)
  inputText.value = ''
  if (currentId === null) sendingNew.value = true
  else pendingQuestions.set(currentId, userMessage)

  try {
    const result = await ask(props.chatbotId, question, currentId)
    if (currentId !== null) pendingQuestions.delete(currentId)
    // 新しい会話は、待っている間に別の会話へ移っていても保存されているので、一覧に足せるように必ず知らせる
    if (currentId === null) {
      emit('conversation-started', { conversationId: result.conversation_id, question })
    }
    if (mySeq === seq) {
      messages.value.push(answerToChatMessage(nextLocalId(), result))
      if (currentId === null) {
        startedId.value = result.conversation_id
        conversationId.value = result.conversation_id
      }
    } else if (currentId !== null && currentId === shownId.value) {
      // 待っている間に別の会話へ移って戻ってきた。質問と回答は保存済みなので読み込み直す
      loadMessages(currentId)
    }
  } catch (error) {
    if (currentId !== null) pendingQuestions.delete(currentId)
    const errorMessage = chatErrorMessage(error)
    if (currentId === shownId.value) {
      // 送れなかった質問は吹き出しから消して入力欄に戻し、そのまま送り直せるようにする
      messages.value = messages.value.filter((message) => message.id !== userMessage.id)
      restoreQuestion(question)
      showError(errorMessage)
    } else {
      // 別の会話を見ている。戻ってきたときに知らせる
      // (新しい会話は続けて何度も送れるので、先に送れなかった質問があれば両方残す)
      const previous = unsentQuestions.get(currentId)
      unsentQuestions.set(currentId, {
        question: previous ? `${previous.question}\n${question}` : question,
        error: errorMessage,
      })
    }
  } finally {
    if (currentId === null && mySeq === seq) sendingNew.value = false
  }
}

// Enter で送信、Shift+Enter で改行。日本語の変換確定の Enter では送信しない
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  send()
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <CommonChatLog class="px-4 py-5 md:px-6" :aria-label="`${botName}との会話`">
      <p v-if="loadingMessages" class="m-auto text-sm text-slate-500" role="status">会話を読み込んでいます…</p>

      <div v-else-if="loadError" class="m-auto flex flex-col items-center gap-3 text-center" role="alert">
        <p class="text-sm text-slate-700">{{ loadError }}</p>
        <UButton size="sm" variant="outline" @click="conversationId && loadMessages(conversationId)">再読み込み</UButton>
      </div>

      <!-- まだ何も話していない新しい会話 -->
      <div v-else-if="messages.length === 0" class="m-auto flex max-w-sm flex-col items-center gap-2 text-center">
        <p class="text-base font-bold text-slate-900">{{ botName }}に質問してみましょう</p>
        <p class="text-sm text-slate-500">登録された資料をもとに回答します。</p>
      </div>

      <template v-else>
        <div v-for="message in messages" :key="message.id" class="flex flex-col gap-1.5">
          <CommonChatBubble :sender="message.sender" :avatar="avatar">{{ message.text }}</CommonChatBubble>

          <!-- 回答の補足(途中で切れたこと・出典)。アイコンの幅だけ右にずらして、吹き出しの左端にそろえる -->
          <div
            v-if="message.sender === 'bot' && (message.incomplete || message.sources?.length)"
            class="flex flex-col gap-1 text-xs text-slate-500"
            :class="{ 'pl-9': avatar }"
          >
            <p v-if="message.incomplete" class="text-amber-700">回答が途中で切れています。続きが必要なら「続けて」と送ってください。</p>
            <p v-if="message.sources?.length">
              出典:
              <template v-for="(source, index) in message.sources" :key="`${source.file_name}-${source.page}`">
                <span v-if="index > 0">、</span>{{ formatSourceLabel(source) }}
              </template>
            </p>
          </div>
        </div>
      </template>

      <CommonTypingIndicator v-if="sending && !loadingMessages" :avatar="avatar" />
    </CommonChatLog>

    <div class="border-t border-slate-200 bg-white px-4 py-3 md:px-6">
      <form class="flex items-end gap-2" @submit.prevent="send">
        <UTextarea
          v-model="inputText"
          class="min-w-0 flex-1"
          :rows="1"
          autoresize
          :maxrows="6"
          :maxlength="MAX_QUESTION_CHARS"
          placeholder="質問を入力（Shift+Enter で改行）"
          aria-label="質問"
          :disabled="loadingMessages || !!loadError"
          @keydown="onKeydown"
        />
        <UButton type="submit" class="flex-none" :disabled="!canSend">送信</UButton>
      </form>
      <p
        v-if="showCounter"
        class="mt-1 text-right text-xs"
        :class="overLimit ? 'text-red-600' : 'text-slate-500'"
        aria-live="polite"
      >
        {{ questionLength }} / {{ MAX_QUESTION_CHARS }}文字<template v-if="overLimit">（上限を超えています）</template>
      </p>
    </div>
  </div>
</template>
