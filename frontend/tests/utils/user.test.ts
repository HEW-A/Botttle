import { describe, expect, it } from 'vitest'
import { formatMemberSince, formatWinRate, toUserInitial } from '../../app/utils/user'

describe('formatWinRate', () => {
  it('勝率を小数1桁で返す', () => {
    expect(formatWinRate(5, 3)).toBe('62.5')
    expect(formatWinRate(1, 2)).toBe('33.3')
  })

  it('全勝・全敗も計算できる', () => {
    expect(formatWinRate(4, 0)).toBe('100.0')
    expect(formatWinRate(0, 4)).toBe('0.0')
  })

  it('対戦していなければ null', () => {
    expect(formatWinRate(0, 0)).toBeNull()
  })
})

describe('formatMemberSince', () => {
  it('日本時間の年月にする', () => {
    expect(formatMemberSince('2026-04-10T03:00:00+00:00')).toBe('2026年4月から利用')
  })

  it('UTC では前の月でも、日本時間で月が変わっていれば次の月にする', () => {
    expect(formatMemberSince('2026-04-30T16:00:00+00:00')).toBe('2026年5月から利用')
  })

  it('日時として読めなければ空文字', () => {
    expect(formatMemberSince('not-a-date')).toBe('')
  })
})

describe('toUserInitial', () => {
  it('ユーザー名の頭文字を大文字で返す', () => {
    expect(toUserInitial('nagane')).toBe('N')
    expect(toUserInitial('  ぼっと')).toBe('ぼ')
  })

  it('ユーザー名が無ければ ?', () => {
    expect(toUserInitial(null)).toBe('?')
    expect(toUserInitial('   ')).toBe('?')
  })
})
