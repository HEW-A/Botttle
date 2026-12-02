import type { LocationQuery, LocationQueryRaw } from 'vue-router'

// 検索結果ページ(/search)の条件。URL のクエリ(?q=...&category=...&page=...)と相互に変換する

/** 1ページに並べる件数(3列で割り切れる数) */
export const SEARCH_PAGE_SIZE = 12
/** 検索キーワードの最大文字数(バックエンドの MAX_QUERY_LENGTH と同じ) */
export const SEARCH_QUERY_MAX_LENGTH = 100
/** 検索キーワードの最大語数(バックエンドの MAX_TERMS と同じ。超えると API が 400 を返す) */
export const SEARCH_MAX_TERMS = 10
// category_id は smallint(バックエンドの CATEGORY_ID_MAX と同じ)
const CATEGORY_ID_MAX = 32767

export interface SearchConditions {
  /** 検索キーワード。未指定なら空文字 */
  q: string
  /** カテゴリID。未指定なら null(すべて) */
  categoryId: number | null
  /** 1始まりのページ番号 */
  page: number
  /** キーワードが SEARCH_MAX_TERMS 語を超えたため、超えた分を捨てたか */
  termsTruncated: boolean
}

function firstValue(value: LocationQuery[string] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' ? v : ''
}

// 半角数字だけの文字列を正の整数として読む。それ以外は null
function parsePositiveInt(value: string, max: number): number | null {
  if (!/^\d+$/.test(value)) return null
  const n = Number(value)
  return n >= 1 && n <= max ? n : null
}

/**
 * キーワードを語に分ける。バックエンドの _split_terms と同じく、空白(全角スペースも含む)で区切り、
 * 大文字・小文字違いの重複は最初に出てきた1語にまとめる
 */
export function splitSearchTerms(q: string): string[] {
  const terms = new Map<string, string>()
  for (const term of q.split(/\s+/)) {
    if (term && !terms.has(term.toLowerCase())) terms.set(term.toLowerCase(), term)
  }
  return [...terms.values()]
}

// 語数が上限を超えたら、先頭から SEARCH_MAX_TERMS 語だけを残す(API が 400 を返さないようにする)
function limitTerms(q: string): { q: string; truncated: boolean } {
  const terms = splitSearchTerms(q)
  if (terms.length <= SEARCH_MAX_TERMS) return { q, truncated: false }
  return { q: terms.slice(0, SEARCH_MAX_TERMS).join(' '), truncated: true }
}

/** URL のクエリを検索条件に変換する。不正な値は「未指定」として扱う */
export function parseSearchQuery(query: LocationQuery): SearchConditions {
  const { q, truncated } = limitTerms(firstValue(query.q).trim().slice(0, SEARCH_QUERY_MAX_LENGTH))
  return {
    q,
    categoryId: parsePositiveInt(firstValue(query.category), CATEGORY_ID_MAX),
    page: parsePositiveInt(firstValue(query.page), Number.MAX_SAFE_INTEGER) ?? 1,
    termsTruncated: truncated,
  }
}

/** 検索条件を URL のクエリに変換する。未指定・1ページ目の項目は URL に出さない */
export function toSearchQuery(conditions: Partial<SearchConditions>): LocationQueryRaw {
  const query: LocationQueryRaw = {}
  const q = conditions.q?.trim()
  if (q) query.q = q
  if (conditions.categoryId) query.category = String(conditions.categoryId)
  if (conditions.page && conditions.page > 1) query.page = String(conditions.page)
  return query
}
