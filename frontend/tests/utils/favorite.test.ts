import { describe, expect, it } from 'vitest'
import { FAVORITE_GENERIC_ERROR, favoriteErrorMessage } from '../../app/utils/favorite'

describe('favoriteErrorMessage', () => {
  it('401・404 は原因が分かる文言にする', () => {
    expect(favoriteErrorMessage({ statusCode: 401 })).toBe('ログインが必要です')
    expect(favoriteErrorMessage({ statusCode: 404 })).toBe('商品が見つかりません')
  })

  it('500や通信エラーは共通の文言にする', () => {
    expect(favoriteErrorMessage({ statusCode: 500 })).toBe(FAVORITE_GENERIC_ERROR)
    expect(favoriteErrorMessage(new TypeError('Failed to fetch'))).toBe(FAVORITE_GENERIC_ERROR)
  })
})
