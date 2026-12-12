import { describe, expect, it } from 'vitest'
import { CART_GENERIC_ERROR, calcSubtotal, cartErrorMessage, getErrorStatus } from '../../app/utils/cart'

// $fetch(ofetch)が投げるエラーと同じ形(statusCode と data)を作る
function fetchError(statusCode?: number, data?: unknown) {
  return Object.assign(new Error('fetch error'), { statusCode, data })
}

describe('getErrorStatus', () => {
  it('statusCode を返す', () => {
    expect(getErrorStatus(fetchError(409))).toBe(409)
  })

  it('ステータスが無い(通信エラーなど)ときは undefined', () => {
    expect(getErrorStatus(fetchError())).toBeUndefined()
    expect(getErrorStatus(new Error('network'))).toBeUndefined()
    expect(getErrorStatus(null)).toBeUndefined()
    expect(getErrorStatus('error')).toBeUndefined()
  })
})

describe('cartErrorMessage', () => {
  it('400・404・409 はAPIの文言をそのまま使う', () => {
    expect(cartErrorMessage(fetchError(400, { error: '自分の商品はカートに入れられません' }))).toBe('自分の商品はカートに入れられません')
    expect(cartErrorMessage(fetchError(400, { error: 'この商品はすでに購入済みです' }))).toBe('この商品はすでに購入済みです')
    expect(cartErrorMessage(fetchError(404, { error: '商品が見つかりません' }))).toBe('商品が見つかりません')
    expect(cartErrorMessage(fetchError(409, { error: 'この商品はすでにカートに入っています' }))).toBe('この商品はすでにカートに入っています')
  })

  it('APIの文言が無いときは、ステータスごとの文言にする', () => {
    expect(cartErrorMessage(fetchError(400))).toBe('この商品はカートに入れられません')
    expect(cartErrorMessage(fetchError(401, {}))).toBe('ログインが必要です')
    expect(cartErrorMessage(fetchError(404, { error: '' }))).toBe('商品が見つかりません')
    expect(cartErrorMessage(fetchError(409, '<html></html>'))).toBe('この商品はすでにカートに入っています')
  })

  it('500などは、APIの文言があっても共通の文言にする', () => {
    expect(cartErrorMessage(fetchError(500, { error: 'Internal Server Error' }))).toBe(CART_GENERIC_ERROR)
    expect(cartErrorMessage(fetchError(503))).toBe(CART_GENERIC_ERROR)
  })

  it('通信エラー(ステータス無し)は共通の文言にする', () => {
    expect(cartErrorMessage(fetchError())).toBe(CART_GENERIC_ERROR)
    expect(cartErrorMessage(new TypeError('Failed to fetch'))).toBe(CART_GENERIC_ERROR)
    expect(cartErrorMessage(undefined)).toBe(CART_GENERIC_ERROR)
  })
})

describe('calcSubtotal', () => {
  it('価格を合計する', () => {
    expect(calcSubtotal([{ price: 48000 }, { price: 12000 }])).toBe(60000)
  })

  it('価格が未設定(null)の商品は 0 として数える', () => {
    expect(calcSubtotal([{ price: 3000 }, { price: null }])).toBe(3000)
  })

  it('空なら 0', () => {
    expect(calcSubtotal([])).toBe(0)
  })
})
