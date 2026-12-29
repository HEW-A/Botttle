<!--
  チャットのサイドバーに出す会話一覧。「新しい会話」ボタンと、過去の会話(新しい順)を並べる。
  タイトルは会話の最初の質問。どの会話を開くかは親が決める(select / new を受けて URL を変える)。
-->
<script setup lang="ts">
import type { ConversationSummary } from '../../../types/chat'
import { conversationTitle, formatConversationDate } from '../../utils/chat'

defineProps<{
  /** 読み込む前は null */
  conversations: ConversationSummary[] | null
  /** 開いている会話。新しい会話なら null */
  activeId: string | null
  loading: boolean
  /** 読み込みに失敗したときの文言。失敗していなければ空文字 */
  error: string
}>()

const emit = defineEmits<{
  select: [conversationId: string]
  new: []
  retry: []
}>()
</script>

<template>
  <nav class="flex min-h-0 flex-1 flex-col" aria-label="会話の一覧">
    <div class="border-b border-slate-200 p-3">
      <UButton block variant="outline" :disabled="activeId === null" @click="emit('new')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        新しい会話
      </UButton>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <p v-if="loading && !conversations" class="px-4 py-3 text-xs text-slate-500" role="status">読み込んでいます…</p>

      <div v-else-if="error && !conversations" class="flex flex-col items-start gap-2 px-4 py-3" role="alert">
        <p class="text-xs text-slate-600">{{ error }}</p>
        <UButton size="xs" variant="ghost" @click="emit('retry')">再読み込み</UButton>
      </div>

      <p v-else-if="!conversations?.length" class="px-4 py-3 text-xs text-slate-500">まだ会話はありません。</p>

      <ul v-else class="flex flex-col py-1">
        <li v-for="conversation in conversations" :key="conversation.conversation_id">
          <button
            type="button"
            class="flex w-full flex-col gap-0.5 border-l-2 px-4 py-2.5 text-left transition-colors"
            :class="
              conversation.conversation_id === activeId
                ? 'border-primary bg-primary-50'
                : 'border-transparent hover:bg-slate-50'
            "
            :aria-current="conversation.conversation_id === activeId ? 'page' : undefined"
            @click="emit('select', conversation.conversation_id)"
          >
            <span
              class="truncate text-sm"
              :class="conversation.conversation_id === activeId ? 'font-bold text-slate-900' : 'text-slate-700'"
            >
              {{ conversationTitle(conversation.title) }}
            </span>
            <span class="text-xs text-slate-500">{{ formatConversationDate(conversation.created_at) }}</span>
          </button>
        </li>
      </ul>
    </div>
  </nav>
</template>
