import { describe, expect, it } from 'vitest'
import { PURCHASE_GENERIC_ERROR, purchaseErrorMessage } from '../../app/utils/purchase'

describe('purchaseErrorMessage', () => {
  it('購入APIの利用者向けエラーを表示する', () => {
    expect(purchaseErrorMessage({ statusCode: 400, data: { error: 'コインの残高が不足しています' } }))
      .toBe('コインの残高が不足しています')
  })

  it('409でAPIの文言が無い場合はカートの再確認を案内する', () => {
    expect(purchaseErrorMessage({ statusCode: 409 })).toBe('商品の内容が変更されています。カートを確認してください')
  })

  it('500や通信エラーの詳細は画面に出さない', () => {
    expect(purchaseErrorMessage({ statusCode: 500, data: { error: 'database error' } })).toBe(PURCHASE_GENERIC_ERROR)
    expect(purchaseErrorMessage(new Error('network error'))).toBe(PURCHASE_GENERIC_ERROR)
  })
})
