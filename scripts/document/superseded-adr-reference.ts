// 置き換え済み・廃止の ADR を指しながら、置き換え先を併記していない文書を拾う純粋関数。
// 判定はファイル単位で、置き換え先の番号か正典のパスが同じファイルのどこかにあれば併記とみなす。

import { unique } from "remeda"

import { readAdrStatus } from "./document-index.ts"

/** 退役した ADR を単独で指す文書1件。`replacement` は ADR の番号か正典のパスで、無いのは廃止。 */
export type SupersededAdrReference = {
  readonly path: string
  readonly adr: string
  readonly replacement?: string
}

type RetiredAdr = { readonly replacement?: string }

const REFERENCE_PATTERNS = [/docs\/architecture\/adr\/(\d{4})-/gu, /ADR (\d{4})(?!\d)/gu]
const COMPANION_PATTERNS = [
  ...REFERENCE_PATTERNS,
  /→ (\d{4})(?!\d)/gu,
  /(docs\/(?:architecture|requirements)\/[\w./-]+\.md)/gu,
]
const SUPERSEDED_STATUS = /^置き換え済み（→ `?([^`）]+)`?）$/u

/**
 * `adrs`（`docs/architecture/adr/` の `NNNN-*.md`）のうち退役したものを、
 * `documents` が置き換え先を併記せずに指していれば、文書と番号の組で返す。
 */
export function findSupersededAdrReferences(
  adrs: readonly { fileName: string; text: string }[],
  documents: readonly { path: string; text: string }[],
): SupersededAdrReference[] {
  const retiredAdrs = readRetiredAdrs(adrs)
  return documents.flatMap(({ path, text }) => {
    const companions = new Set([path, ...capturesIn(text, COMPANION_PATTERNS)])
    return capturesIn(text, REFERENCE_PATTERNS).flatMap((adr) => {
      const retired = retiredAdrs.get(adr)
      if (retired === undefined) return []
      if (retired.replacement !== undefined && companions.has(retired.replacement)) return []
      return [{ path, adr, ...retired }]
    })
  })
}

function readRetiredAdrs(
  adrs: readonly { fileName: string; text: string }[],
): ReadonlyMap<string, RetiredAdr> {
  return new Map(
    adrs.flatMap(({ fileName, text }): [string, RetiredAdr][] => {
      const status = readAdrStatus(text)
      const adr = fileName.slice(0, 4)
      if (status === "廃止") return [[adr, {}]]
      const replacement = SUPERSEDED_STATUS.exec(status ?? "")?.[1]
      return replacement === undefined ? [] : [[adr, { replacement }]]
    }),
  )
}

function capturesIn(text: string, patterns: readonly RegExp[]): string[] {
  return unique(
    patterns
      .flatMap((pattern) => [...text.matchAll(pattern)])
      .flatMap((match) => (match[1] === undefined ? [] : [match[1]]))
      .toSorted(),
  )
}
