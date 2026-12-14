import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppToast } from '../../app/composables/useAppToast'

// Nuxt UI の useToast は自動インポートのため、テストではグローバルに用意する
const addMock = vi.fn()
vi.stubGlobal('useToast', () => ({ add: addMock }))

beforeEach(() => {
  addMock.mockReset()
})

describe('useAppToast', () => {
  it('showSuccess は success 色で、閉じるボタンなしのトーストを出す', () => {
    useAppToast().showSuccess('カートに追加しました')
    expect(addMock).toHaveBeenCalledWith({ title: 'カートに追加しました', color: 'success', close: false })
  })

  it('showError は error 色で、閉じるボタンなしのトーストを出す', () => {
    useAppToast().showError('商品が見つかりません')
    expect(addMock).toHaveBeenCalledWith({ title: '商品が見つかりません', color: 'error', close: false })
  })
})
