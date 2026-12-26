import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

// Nuxt の自動インポートはグローバルに用意し、その後でコンポーネントを動的 import する
const fetchChatInfoMock = vi.fn()
const fetchConversationsMock = vi.fn()
const route = reactive({ query: {} as Record<string, string> })
const pushMock = vi.fn((to: { query: Record<string, string> }) => {
  route.query = to.query
})
const replaceMock = vi.fn((to: { query: Record<string, string> }) => {
  route.query = to.query
})

vi.stubGlobal('ref', ref)
vi.stubGlobal('computed', computed)
vi.stubGlobal('onMounted', onMounted)
vi.stubGlobal('onBeforeUnmount', onBeforeUnmount)
vi.stubGlobal('useHead', vi.fn())
vi.stubGlobal('useRoute', () => route)
vi.stubGlobal('useRouter', () => ({ push: pushMock, replace: replaceMock }))
vi.stubGlobal('useBotChat', () => ({ fetchChatInfo: fetchChatInfoMock, fetchConversations: fetchConversationsMock }))

const ChatScreen = (await import('../../app/components/chat/ChatScreen.vue')).default

const BOT = '11111111-1111-1111-1111-111111111111'
const INFO = { chatbot_id: BOT, bot_name: '家電サポート', thumbnail_url: null, is_creator: false }
const CONVERSATIONS = [
  { conversation_id: 'c2', created_at: '2026-12-20T00:00:00+00:00', title: '2つ目' },
  { conversation_id: 'c1', created_at: '2026-12-19T00:00:00+00:00', title: '1つ目' },
]

const passthrough = (tag: string) =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { slots, attrs }) {
      return () => h(tag, attrs, slots.default?.())
    },
  })

// 会話部分と会話一覧は、受け取った値を確かめられるだけの部品に置き換える
const ChatRoomStub = defineComponent({
  name: 'ChatRoom',
  props: ['conversationId', 'chatbotId', 'botName', 'avatar'],
  emits: ['update:conversationId', 'conversation-started'],
  setup: () => () => h('div', { class: 'room' }),
})
const ConversationListStub = defineComponent({
  name: 'ChatConversationList',
  props: ['conversations', 'activeId', 'loading', 'error'],
  emits: ['select', 'new', 'retry'],
  setup: () => () => h('div', { class: 'list' }),
})

function setup(props: { creatorOnly?: boolean } = {}) {
  return mount(ChatScreen, {
    props: { chatbotId: BOT, ...props },
    global: {
      stubs: {
        ChatRoom: ChatRoomStub,
        ChatConversationList: ConversationListStub,
        CommonPageContainer: passthrough('div'),
        UCard: passthrough('div'),
        UButton: passthrough('button'),
        UBadge: passthrough('span'),
        ProductThumbnail: passthrough('div'),
      },
    },
  })
}

beforeEach(() => {
  route.query = {}
  fetchChatInfoMock.mockReset()
  fetchConversationsMock.mockReset()
  pushMock.mockClear()
  replaceMock.mockClear()
})

describe('読み込み', () => {
  it('ボットの情報と会話一覧を読み込み、URL の c を開く会話にする', async () => {
    route.query = { c: 'c1' }
    fetchChatInfoMock.mockResolvedValueOnce(INFO)
    fetchConversationsMock.mockResolvedValueOnce(CONVERSATIONS)
    const wrapper = setup()
    await flushPromises()

    expect(wrapper.text()).toContain('家電サポート')
    expect(fetchConversationsMock).toHaveBeenCalledWith(BOT)
    const room = wrapper.findComponent(ChatRoomStub)
    expect(room.props('conversationId')).toBe('c1')
    // 一覧は広い画面用の1つだけ(スマホ用は開いたときだけ出す)
    const list = wrapper.findComponent(ConversationListStub)
    expect(list.props('conversations')).toEqual(CONVERSATIONS)
    expect(list.props('activeId')).toBe('c1')
  })

  it('URL に c が無ければ新しい会話(null)にする', async () => {
    fetchChatInfoMock.mockResolvedValueOnce(INFO)
    fetchConversationsMock.mockResolvedValueOnce([])
    const wrapper = setup()
    await flushPromises()

    expect(wrapper.findComponent(ChatRoomStub).props('conversationId')).toBeNull()
  })

  it('購入していなければ案内を出し、会話一覧は読み込まない', async () => {
    fetchChatInfoMock.mockRejectedValueOnce({ statusCode: 403 })
    const wrapper = setup()
    await flushPromises()

    expect(wrapper.text()).toContain('このチャットボットはまだ利用できません')
    expect(wrapper.findComponent(ChatRoomStub).exists()).toBe(false)
    expect(fetchConversationsMock).not.toHaveBeenCalled()
  })

  it('会話一覧の読み込みに失敗しても、会話はできる', async () => {
    fetchChatInfoMock.mockResolvedValueOnce(INFO)
    fetchConversationsMock.mockRejectedValueOnce({ statusCode: 500 })
    const wrapper = setup()
    await flushPromises()

    expect(wrapper.findComponent(ChatRoomStub).exists()).toBe(true)
    expect(wrapper.findComponent(ConversationListStub).props('error')).not.toBe('')
  })
})

describe('会話の切り替え', () => {
  async function ready() {
    fetchChatInfoMock.mockResolvedValueOnce(INFO)
    fetchConversationsMock.mockResolvedValueOnce([...CONVERSATIONS])
    const wrapper = setup()
    await flushPromises()
    return wrapper
  }

  it('一覧から選ぶと、履歴に残して URL の c を変える', async () => {
    const wrapper = await ready()
    wrapper.findComponent(ConversationListStub).vm.$emit('select', 'c2')
    await flushPromises()

    expect(pushMock).toHaveBeenCalledWith({ query: { c: 'c2' } })
    expect(wrapper.findComponent(ChatRoomStub).props('conversationId')).toBe('c2')
  })

  it('「新しい会話」を押すと、履歴に残して URL の c を消す', async () => {
    route.query = { c: 'c1' }
    const wrapper = await ready()
    wrapper.findComponent(ConversationListStub).vm.$emit('new')
    await flushPromises()

    expect(pushMock).toHaveBeenCalledWith({ query: {} })
    expect(wrapper.findComponent(ChatRoomStub).props('conversationId')).toBeNull()
  })

  it('開いている会話を選び直しても、URL は変えない', async () => {
    route.query = { c: 'c1' }
    const wrapper = await ready()
    wrapper.findComponent(ConversationListStub).vm.$emit('select', 'c1')
    await flushPromises()

    expect(pushMock).not.toHaveBeenCalled()
  })

  it('新しい会話ができたら、履歴を増やさずに c を書き換え、一覧の先頭に足す', async () => {
    const wrapper = await ready()
    const room = wrapper.findComponent(ChatRoomStub)
    room.vm.$emit('update:conversationId', 'c3')
    room.vm.$emit('conversation-started', { conversationId: 'c3', question: '  新しい\n質問 ' })
    await flushPromises()

    expect(replaceMock).toHaveBeenCalledWith({ query: { c: 'c3' } })
    expect(pushMock).not.toHaveBeenCalled()
    const conversations = wrapper.findComponent(ConversationListStub).props('conversations')
    expect(conversations.map((c: { conversation_id: string }) => c.conversation_id)).toEqual(['c3', 'c2', 'c1'])
    expect(conversations[0].title).toBe('新しい 質問')
  })
})

describe('作成者だけの画面(テストページ)', () => {
  it('作成者でなければ案内を出し、会話一覧は読み込まない', async () => {
    fetchChatInfoMock.mockResolvedValueOnce({ ...INFO, is_creator: false })
    const wrapper = setup({ creatorOnly: true })
    await flushPromises()

    expect(wrapper.text()).toContain('テストできるのは作成者だけです')
    expect(wrapper.findComponent(ChatRoomStub).exists()).toBe(false)
    expect(fetchConversationsMock).not.toHaveBeenCalled()
  })

  it('作成者なら、テストの印を付けて会話を出す', async () => {
    fetchChatInfoMock.mockResolvedValueOnce({ ...INFO, is_creator: true })
    fetchConversationsMock.mockResolvedValueOnce([])
    const wrapper = setup({ creatorOnly: true })
    await flushPromises()

    expect(wrapper.text()).toContain('テスト')
    expect(wrapper.findComponent(ChatRoomStub).exists()).toBe(true)
  })
})
