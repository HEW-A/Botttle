import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, nextTick, reactive, ref, watch } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'

// Nuxt の自動インポートはグローバルに用意し、その後でコンポーネントを動的 import する
const fetchMessagesMock = vi.fn()
const askMock = vi.fn()
const showErrorMock = vi.fn()

vi.stubGlobal('ref', ref)
vi.stubGlobal('reactive', reactive)
vi.stubGlobal('computed', computed)
vi.stubGlobal('watch', watch)
vi.stubGlobal('useBotChat', () => ({ fetchMessages: fetchMessagesMock, ask: askMock }))
vi.stubGlobal('useAppToast', () => ({ showError: showErrorMock, showSuccess: vi.fn() }))

const ChatRoom = (await import('../../app/components/chat/ChatRoom.vue')).default

const BOT = '11111111-1111-1111-1111-111111111111'

// Nuxt UI と共通部品は、中身を出すだけの簡単な部品に置き換える
const passthrough = (tag: string) =>
  defineComponent({
    inheritAttrs: false,
    setup(_, { slots, attrs }) {
      return () => h(tag, attrs, slots.default?.())
    },
  })

const UTextareaStub = defineComponent({
  props: { modelValue: { type: String, default: '' }, disabled: Boolean },
  emits: ['update:modelValue', 'keydown'],
  setup(props, { emit }) {
    return () =>
      h('textarea', {
        value: props.modelValue,
        disabled: props.disabled,
        onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value),
        onKeydown: (e: KeyboardEvent) => emit('keydown', e),
      })
  },
})

const ChatBubbleStub = defineComponent({
  props: { sender: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h('p', { class: 'bubble', 'data-sender': props.sender }, slots.default?.())
  },
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function setup(conversationId: string | null = null) {
  const wrapper = mount(ChatRoom, {
    props: { chatbotId: BOT, botName: '家電サポート', conversationId },
    global: {
      stubs: {
        CommonChatLog: passthrough('div'),
        CommonChatBubble: ChatBubbleStub,
        CommonTypingIndicator: defineComponent({ setup: () => () => h('span', { class: 'typing' }) }),
        UButton: passthrough('button'),
        UTextarea: UTextareaStub,
      },
    },
  })
  // 親の v-model と同じように、子が書き換えた conversationId を props に戻す
  wrapper.setProps({ 'onUpdate:conversationId': (id: string | null) => wrapper.setProps({ conversationId: id }) })
  return wrapper
}

const bubbles = (wrapper: ReturnType<typeof setup>) =>
  wrapper.findAll('.bubble').map((b) => [b.attributes('data-sender'), b.text()])

async function typeAndSend(wrapper: ReturnType<typeof setup>, text: string) {
  await wrapper.find('textarea').setValue(text)
  await wrapper.find('form').trigger('submit')
}

beforeEach(() => {
  fetchMessagesMock.mockReset()
  askMock.mockReset()
  showErrorMock.mockReset()
})

describe('新しい会話', () => {
  it('最初は案内だけを出し、メッセージは読み込まない', () => {
    const wrapper = setup(null)
    expect(wrapper.text()).toContain('家電サポートに質問してみましょう')
    expect(fetchMessagesMock).not.toHaveBeenCalled()
  })

  it('送信すると質問と回答を出し、できた会話のIDを知らせる(読み込み直さない)', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    const wrapper = setup(null)

    await typeAndSend(wrapper, '  防水？ ')
    // 回答を待っている間は、質問と入力中の表示を出し、入力欄を空にする
    expect(bubbles(wrapper)).toEqual([['user', '防水？']])
    expect(wrapper.find('.typing').exists()).toBe(true)
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    expect(askMock).toHaveBeenCalledWith(BOT, '防水？', null)

    answer.resolve({
      answer: 'はい、防水です',
      sources: [{ file_name: 'manual.pdf', page: 3, similarity: 0.9 }],
      conversation_id: 'c1',
      incomplete: false,
    })
    await flushPromises()

    expect(bubbles(wrapper)).toEqual([
      ['user', '防水？'],
      ['bot', 'はい、防水です'],
    ])
    expect(wrapper.text()).toContain('manual.pdf（3ページ）')
    expect(wrapper.find('.typing').exists()).toBe(false)
    expect(wrapper.emitted('update:conversationId')).toEqual([['c1']])
    expect(wrapper.emitted('conversation-started')).toEqual([[{ conversationId: 'c1', question: '防水？' }]])
    expect(fetchMessagesMock).not.toHaveBeenCalled()
  })

  it('2回目以降は、同じ会話のIDを付けて送る', async () => {
    askMock.mockResolvedValueOnce({ answer: 'はい', sources: [], conversation_id: 'c1', incomplete: false })
    askMock.mockResolvedValueOnce({ answer: '1万円です', sources: [], conversation_id: 'c1', incomplete: true })
    const wrapper = setup(null)

    await typeAndSend(wrapper, '防水？')
    await flushPromises()
    await typeAndSend(wrapper, 'いくら？')
    await flushPromises()

    expect(askMock).toHaveBeenLastCalledWith(BOT, 'いくら？', 'c1')
    expect(bubbles(wrapper)).toHaveLength(4)
    expect(wrapper.text()).toContain('回答が途中で切れています')
    expect(wrapper.emitted('conversation-started')).toHaveLength(1)
  })

  it('親が会話のIDを反映する前に次の質問を送っても、同じ会話の続きにする', async () => {
    askMock.mockResolvedValue({ answer: 'はい', sources: [], conversation_id: 'c1', incomplete: false })
    // v-model の書き換えを受け取るが、まだ props に戻していない親(URL の書き換えが遅れている状態)。
    // 受け取り口を渡さないと defineModel が子の中で値を書き換えてしまうので、何もしない受け取り口を渡す
    const wrapper = mount(ChatRoom, {
      props: { chatbotId: BOT, botName: '家電サポート', conversationId: null, 'onUpdate:conversationId': () => {} },
      global: {
        stubs: {
          CommonChatLog: passthrough('div'),
          CommonChatBubble: ChatBubbleStub,
          CommonTypingIndicator: passthrough('span'),
          UButton: passthrough('button'),
          UTextarea: UTextareaStub,
        },
      },
    })

    await typeAndSend(wrapper as ReturnType<typeof setup>, '防水？')
    await flushPromises()
    await typeAndSend(wrapper as ReturnType<typeof setup>, 'いくら？')
    await flushPromises()

    expect(askMock).toHaveBeenLastCalledWith(BOT, 'いくら？', 'c1')
    expect(wrapper.emitted('conversation-started')).toHaveLength(1)
  })

  it('送信に失敗したら、質問を吹き出しから消して入力欄に戻し、エラーを出す', async () => {
    askMock.mockRejectedValueOnce({ statusCode: 503, data: { error: '回答を生成できませんでした' } })
    const wrapper = setup(null)

    await typeAndSend(wrapper, '防水？')
    await flushPromises()

    expect(bubbles(wrapper)).toEqual([])
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('防水？')
    expect(showErrorMock).toHaveBeenCalledWith('回答を生成できませんでした')
    expect(wrapper.emitted('update:conversationId')).toBeUndefined()
  })

  it('空白だけの質問は送らない', async () => {
    const wrapper = setup(null)
    await typeAndSend(wrapper, '   ')
    expect(askMock).not.toHaveBeenCalled()
  })
})

describe('Enter での送信', () => {
  it('Enter で送信し、Shift+Enter や変換中の Enter では送らない', async () => {
    askMock.mockResolvedValue({ answer: 'はい', sources: [], conversation_id: 'c1', incomplete: false })
    const wrapper = setup(null)
    const textarea = wrapper.find('textarea')

    await textarea.setValue('防水？')
    await textarea.trigger('keydown', { key: 'Enter', shiftKey: true })
    await textarea.trigger('keydown', { key: 'Enter', isComposing: true })
    expect(askMock).not.toHaveBeenCalled()

    await textarea.trigger('keydown', { key: 'Enter' })
    expect(askMock).toHaveBeenCalledTimes(1)
  })
})

describe('過去の会話', () => {
  it('会話のIDを渡すと、その会話のメッセージを読み込む(ai は bot の吹き出しにする)', async () => {
    fetchMessagesMock.mockResolvedValueOnce([
      { message_id: 'm1', role: 'user', content: '防水？', created_at: '' },
      { message_id: 'm2', role: 'ai', content: 'はい', created_at: '' },
    ])
    const wrapper = setup('c1')
    expect(wrapper.text()).toContain('会話を読み込んでいます')

    await flushPromises()

    expect(fetchMessagesMock).toHaveBeenCalledWith(BOT, 'c1')
    expect(bubbles(wrapper)).toEqual([
      ['user', '防水？'],
      ['bot', 'はい'],
    ])
  })

  it('読み込みに失敗したら、エラーと再読み込みのボタンを出す', async () => {
    fetchMessagesMock.mockRejectedValueOnce({ statusCode: 404, data: { error: '会話が見つかりません' } })
    const wrapper = setup('c1')
    await flushPromises()

    expect(wrapper.text()).toContain('会話が見つかりません')
    expect(wrapper.text()).toContain('再読み込み')
  })

  it('読み込み中に別の会話へ切り替えたら、前の会話の結果では上書きしない', async () => {
    const first = deferred<unknown[]>()
    fetchMessagesMock.mockReturnValueOnce(first.promise)
    fetchMessagesMock.mockResolvedValueOnce([{ message_id: 'm3', role: 'user', content: '別の会話', created_at: '' }])
    const wrapper = setup('c1')

    await wrapper.setProps({ conversationId: 'c2' })
    await flushPromises()
    first.resolve([{ message_id: 'm1', role: 'user', content: '前の会話', created_at: '' }])
    await flushPromises()

    expect(bubbles(wrapper)).toEqual([['user', '別の会話']])
  })

  it('新しい会話(null)に切り替えたら、メッセージを空にする', async () => {
    fetchMessagesMock.mockResolvedValueOnce([{ message_id: 'm1', role: 'user', content: '防水？', created_at: '' }])
    const wrapper = setup('c1')
    await flushPromises()

    await wrapper.setProps({ conversationId: null })
    await nextTick()

    expect(bubbles(wrapper)).toEqual([])
    expect(wrapper.text()).toContain('家電サポートに質問してみましょう')
  })
})

describe('回答待ちの間に会話を切り替えたとき', () => {
  const HISTORY_C1 = [
    { message_id: 'm1', role: 'user', content: '防水？', created_at: '' },
    { message_id: 'm2', role: 'ai', content: 'はい', created_at: '' },
  ]

  it('戻ってくると質問と入力中の表示を出し、回答が届いたら読み込み直す', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    fetchMessagesMock.mockResolvedValueOnce([]) // c1(最初)
    fetchMessagesMock.mockResolvedValueOnce([]) // c2
    fetchMessagesMock.mockResolvedValueOnce([]) // c1(戻ったとき。質問はまだ保存されていない)
    fetchMessagesMock.mockResolvedValueOnce(HISTORY_C1) // c1(回答が届いたあと)
    const wrapper = setup('c1')
    await flushPromises()

    await typeAndSend(wrapper, '防水？')
    await wrapper.setProps({ conversationId: 'c2' })
    await flushPromises()
    // 別の会話では、入力中の表示を出さず送信もできる
    expect(wrapper.find('.typing').exists()).toBe(false)

    await wrapper.setProps({ conversationId: 'c1' })
    await flushPromises()
    expect(bubbles(wrapper)).toEqual([['user', '防水？']])
    expect(wrapper.find('.typing').exists()).toBe(true)

    answer.resolve({ answer: 'はい', sources: [], conversation_id: 'c1', incomplete: false })
    await flushPromises()

    expect(fetchMessagesMock).toHaveBeenCalledTimes(4)
    expect(bubbles(wrapper)).toEqual([
      ['user', '防水？'],
      ['bot', 'はい'],
    ])
    expect(wrapper.find('.typing').exists()).toBe(false)
  })

  it('戻ったあとに送信に失敗したら、質問を消して入力欄に戻し、エラーを出す', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    fetchMessagesMock.mockResolvedValue([])
    const wrapper = setup('c1')
    await flushPromises()

    await typeAndSend(wrapper, '防水？')
    await wrapper.setProps({ conversationId: 'c2' })
    await flushPromises()
    await wrapper.setProps({ conversationId: 'c1' })
    await flushPromises()

    answer.reject({ statusCode: 503, data: { error: '回答を生成できませんでした' } })
    await flushPromises()

    expect(bubbles(wrapper)).toEqual([])
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('防水？')
    expect(showErrorMock).toHaveBeenCalledWith('回答を生成できませんでした')
  })

  it('別の会話を見ている間に失敗したら、戻ってきたときにエラーを出して入力欄に戻す', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    fetchMessagesMock.mockResolvedValue([])
    const wrapper = setup('c1')
    await flushPromises()

    await typeAndSend(wrapper, '防水？')
    await wrapper.setProps({ conversationId: 'c2' })
    await flushPromises()
    answer.reject({ statusCode: 503, data: { error: '回答を生成できませんでした' } })
    await flushPromises()
    // 別の会話では知らせない
    expect(showErrorMock).not.toHaveBeenCalled()

    await wrapper.setProps({ conversationId: 'c1' })
    await flushPromises()

    expect(bubbles(wrapper)).toEqual([])
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('防水？')
    expect(showErrorMock).toHaveBeenCalledWith('回答を生成できませんでした')
  })
})

describe('新しい会話の回答待ちの間に会話を切り替えたとき', () => {
  it('できた会話を知らせる(画面は切り替えた先のまま)', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    fetchMessagesMock.mockResolvedValueOnce([{ message_id: 'm1', role: 'user', content: '前の会話', created_at: '' }])
    const wrapper = setup(null)

    await typeAndSend(wrapper, '防水？')
    await wrapper.setProps({ conversationId: 'c0' })
    await flushPromises()

    answer.resolve({ answer: 'はい', sources: [], conversation_id: 'c1', incomplete: false })
    await flushPromises()

    expect(wrapper.emitted('conversation-started')).toEqual([[{ conversationId: 'c1', question: '防水？' }]])
    expect(wrapper.emitted('update:conversationId')).toBeUndefined()
    expect(bubbles(wrapper)).toEqual([['user', '前の会話']])
  })
})

describe('回答待ちの間に次の質問を書き始めていたとき', () => {
  it('送信に失敗したら、送れなかった質問を入力中の文の前に足して戻す', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    const wrapper = setup(null)

    await typeAndSend(wrapper, '防水？')
    await wrapper.find('textarea').setValue('いくら？')
    answer.reject({ statusCode: 503, data: { error: '回答を生成できませんでした' } })
    await flushPromises()

    expect(bubbles(wrapper)).toEqual([])
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('防水？\nいくら？')
    expect(showErrorMock).toHaveBeenCalledWith('回答を生成できませんでした')
  })

  it('戻した結果、文字数の上限を超えたら送信できない', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    const wrapper = setup(null)

    await typeAndSend(wrapper, 'あ'.repeat(600))
    await wrapper.find('textarea').setValue('い'.repeat(600))
    answer.reject({ statusCode: 503, data: { error: '回答を生成できませんでした' } })
    await flushPromises()

    expect(wrapper.text()).toContain('上限を超えています')
    await wrapper.find('form').trigger('submit')
    expect(askMock).toHaveBeenCalledTimes(1)
  })
})

describe('新しい会話の送信が、会話を切り替えたあとに失敗したとき', () => {
  const FAILURE = { statusCode: 503, data: { error: '回答を生成できませんでした' } }
  const inputValue = (wrapper: ReturnType<typeof setup>) =>
    (wrapper.find('textarea').element as HTMLTextAreaElement).value

  async function switchTo(wrapper: ReturnType<typeof setup>, conversationId: string | null) {
    await wrapper.setProps({ conversationId })
    await flushPromises()
  }

  it('別の会話を見ている間に失敗したら、新しい会話に戻ったときにエラーを出して入力欄に戻す', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    fetchMessagesMock.mockResolvedValue([])
    const wrapper = setup(null)

    await typeAndSend(wrapper, '防水？')
    await switchTo(wrapper, 'c0')
    answer.reject(FAILURE)
    await flushPromises()
    // 別の会話では知らせない
    expect(showErrorMock).not.toHaveBeenCalled()
    expect(inputValue(wrapper)).toBe('')

    await switchTo(wrapper, null)
    expect(inputValue(wrapper)).toBe('防水？')
    expect(showErrorMock).toHaveBeenCalledTimes(1)
    expect(showErrorMock).toHaveBeenCalledWith('回答を生成できませんでした')
  })

  it('新しい会話に戻ったあとに失敗したら、その場でエラーを出して入力欄に戻す', async () => {
    const answer = deferred<unknown>()
    askMock.mockReturnValueOnce(answer.promise)
    fetchMessagesMock.mockResolvedValue([])
    const wrapper = setup(null)

    await typeAndSend(wrapper, '防水？')
    await switchTo(wrapper, 'c0')
    await switchTo(wrapper, null)
    answer.reject(FAILURE)
    await flushPromises()

    expect(inputValue(wrapper)).toBe('防水？')
    expect(showErrorMock).toHaveBeenCalledTimes(1)
  })

  it('新しい会話の質問が続けて失敗しても、両方の質問を戻す', async () => {
    const first = deferred<unknown>()
    const second = deferred<unknown>()
    askMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    fetchMessagesMock.mockResolvedValue([])
    const wrapper = setup(null)

    await typeAndSend(wrapper, '防水？')
    await switchTo(wrapper, 'c0')
    await switchTo(wrapper, null)
    await typeAndSend(wrapper, 'いくら？')
    await switchTo(wrapper, 'c0')
    first.reject(FAILURE)
    second.reject(FAILURE)
    await flushPromises()

    await switchTo(wrapper, null)
    expect(inputValue(wrapper)).toBe('防水？\nいくら？')
  })
})
