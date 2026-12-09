import { describe, expect, it } from 'vitest'
import { parseSearchQuery, SEARCH_MAX_TERMS, SEARCH_QUERY_MAX_LENGTH, splitSearchTerms, toSearchQuery } from '../../app/utils/search'

describe('parseSearchQuery', () => {
  it('未指定なら、キーワードなし・すべてのカテゴリ・1ページ目', () => {
    expect(parseSearchQuery({})).toEqual({ q: '', categoryId: null, page: 1, termsTruncated: false })
  })

  it('q・category・page を読み取る(キーワードの前後の空白は除く)', () => {
    expect(parseSearchQuery({ q: '  英語 ', category: '3', page: '2' })).toEqual({ q: '英語', categoryId: 3, page: 2, termsTruncated: false })
  })

  it('同じ項目が複数あるときは最初の値を使う', () => {
    expect(parseSearchQuery({ q: ['英語', '中国語'], category: ['2', '5'] })).toEqual({ q: '英語', categoryId: 2, page: 1, termsTruncated: false })
  })

  it('不正なカテゴリ・ページは未指定として扱う', () => {
    for (const value of ['0', '-1', 'abc', '1.5', '２', ' 3', '32768']) {
      const result = parseSearchQuery({ category: value, page: value })
      expect(result.categoryId).toBeNull()
      if (value !== '32768') expect(result.page).toBe(1)
    }
  })

  it('キーワードは最大文字数で切る', () => {
    const long = 'あ'.repeat(SEARCH_QUERY_MAX_LENGTH + 5)
    expect(parseSearchQuery({ q: long }).q).toHaveLength(SEARCH_QUERY_MAX_LENGTH)
  })

  it('語数が上限以内なら、キーワードはそのまま', () => {
    const q = Array.from({ length: SEARCH_MAX_TERMS }, (_, i) => `w${i + 1}`).join('　')
    expect(parseSearchQuery({ q })).toMatchObject({ q, termsTruncated: false })
  })

  it('語数が上限を超えたら、先頭から上限の語数だけを残す', () => {
    const words = Array.from({ length: SEARCH_MAX_TERMS + 2 }, (_, i) => `w${i + 1}`)
    const result = parseSearchQuery({ q: words.join(' ') })
    expect(result.q).toBe(words.slice(0, SEARCH_MAX_TERMS).join(' '))
    expect(result.termsTruncated).toBe(true)
  })

  it('大文字・小文字違いの重複は1語として数える(バックエンドと同じ)', () => {
    const words = Array.from({ length: SEARCH_MAX_TERMS }, (_, i) => `w${i + 1}`)
    const q = [...words, 'W1', 'w2'].join(' ')
    expect(parseSearchQuery({ q })).toMatchObject({ q, termsTruncated: false })
  })
})

describe('splitSearchTerms', () => {
  it('半角・全角の空白で区切り、大文字・小文字違いの重複は最初の1語にまとめる', () => {
    expect(splitSearchTerms(' English　メール  english EMAIL ')).toEqual(['English', 'メール', 'EMAIL'])
  })
})

describe('toSearchQuery', () => {
  it('指定した条件だけを URL のクエリにする', () => {
    expect(toSearchQuery({ q: '英語', categoryId: 3, page: 2 })).toEqual({ q: '英語', category: '3', page: '2' })
  })

  it('空のキーワード・カテゴリなし・1ページ目は URL に出さない', () => {
    expect(toSearchQuery({ q: '  ', categoryId: null, page: 1 })).toEqual({})
  })

  it('parseSearchQuery と組み合わせると元の条件に戻る', () => {
    const conditions = { q: 'メール 添削', categoryId: 1, page: 4 }
    expect(parseSearchQuery(toSearchQuery(conditions) as Record<string, string>)).toEqual({ ...conditions, termsTruncated: false })
  })
})
