// バックエンドの「RAG チャットAPI」(backend/bot_chat/routes.py)が返すJSONの型と、
// チャット画面で使うメッセージの型

/** GET /api/bots/<chatbot_id>/chat-info */
export interface ChatInfo {
  chatbot_id: string
  bot_name: string
  thumbnail_url: string | null
  /** ログイン中のユーザーがこのボットの作成者か(false なら購入者) */
  is_creator: boolean
}

/** 回答の出典(どの資料の何ページを使ったか) */
export interface ChatSource {
  file_name: string
  /** ページが分からない資料では null */
  page: number | null
  similarity: number
}

/** POST /api/bots/<chatbot_id>/ask の送る中身 */
export interface AskRequest {
  question: string
  /** 省略すると新しい会話になる */
  conversation_id?: string
}

/** POST /api/bots/<chatbot_id>/ask */
export interface AskResponse {
  answer: string
  sources: ChatSource[]
  conversation_id: string
  /** 回答が途中で切れたか(出力の上限に達したときなど) */
  incomplete: boolean
}

/** 会話一覧の1件 */
export interface ConversationSummary {
  conversation_id: string
  created_at: string
  /** 最初の質問(長ければ切り詰め済み)。メッセージが無い会話では null */
  title: string | null
}

/** GET /api/bots/<chatbot_id>/conversations */
export interface ConversationsResponse {
  conversations: ConversationSummary[]
}

/** 保存されているメッセージ。role は質問なら user、回答なら ai */
export interface ApiChatMessage {
  message_id: string
  role: 'user' | 'ai'
  content: string
  created_at: string
}

/** GET /api/bots/<chatbot_id>/conversations/<conversation_id>/messages */
export interface MessagesResponse {
  conversation_id: string
  messages: ApiChatMessage[]
}

/** 画面に出すメッセージ1件(吹き出し1つ分) */
export interface ChatMessage {
  id: string
  /** ChatBubble の sender に合わせる */
  sender: 'user' | 'bot'
  text: string
  /** 出典。送ったその場の回答にだけ付く(保存済みの履歴には出典が残っていないため) */
  sources?: ChatSource[]
  /** 回答が途中で切れたか */
  incomplete?: boolean
}
