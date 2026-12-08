// 自動の記憶のファイル1件を記憶1件へ写すことと、記憶を表示の順に並べること。
// 頭（front matter）は Claude Code が書く1行ずつの `key: value` と、`metadata:` の下の字下げした行だけを読む。YAML 全体は読まない。

import { sortBy, uniqueBy } from "remeda"

import {
  AUTO_MEMORY_TYPE_VALUES,
  type AutoMemoryEntry,
  type AutoMemoryType,
} from "../../../shared/auto-memory/auto-memory.ts"

/** 保存先の直下の `.md` 1件の読み。 */
export type AutoMemoryFile = {
  readonly fileName: string
  readonly text: string
  readonly updatedAtEpochMilliseconds: number
}

/** 索引の `](<名前>.md)` のうち `/` を含まない名前を、初出の順に返す。 */
export function indexedFileNamesOf(indexText: string): readonly string[] {
  const names = [...indexText.matchAll(/\]\(([^()\s/]+\.md)\)/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  )
  return [...new Set(names)]
}

export function autoMemoryEntryOf(file: AutoMemoryFile, indexed: boolean): AutoMemoryEntry {
  const { fields, body } = frontMatterOf(file.text)
  const description = fields.get("description")
  return {
    fileName: file.fileName,
    title: fields.get("name") ?? file.fileName.replace(/\.md$/, ""),
    ...(description === undefined ? {} : { description }),
    type: autoMemoryTypeOf(fields.get("type") ?? fields.get("metadata.type")),
    updatedAtEpochMilliseconds: file.updatedAtEpochMilliseconds,
    indexed,
    body,
  }
}

/** 索引が名指す順 → 索引に無いものを更新の新しい順（同時刻は名前順）。索引が名指すのに無いファイルは出さない。 */
export function orderAutoMemoryEntries(
  entries: readonly AutoMemoryEntry[],
  indexedFileNames: readonly string[],
): readonly AutoMemoryEntry[] {
  const byFileName = new Map(entries.map((entry) => [entry.fileName, entry]))
  const indexed = indexedFileNames.flatMap((fileName) => {
    const entry = byFileName.get(fileName)
    return entry === undefined ? [] : [entry]
  })
  const unindexed = sortBy(
    entries.filter((entry) => !entry.indexed),
    [(entry) => entry.updatedAtEpochMilliseconds, "desc"],
    [(entry) => entry.fileName, "asc"],
  )
  return [...indexed, ...unindexed]
}

type FrontMatter = {
  /** `metadata` の下の行の鍵は `metadata.<key>`。同じ鍵が2度あれば先の値 */
  readonly fields: ReadonlyMap<string, string>
  readonly body: string
}

type HeadPair = { readonly path: string; readonly value: string }

const FENCE = "---"

const HEAD_PAIR = /^(\s*)([A-Za-z_][\w-]*):(.*)$/

/** 1行目が `---` で、閉じる `---` の行があるときだけ頭として読む。頭が無ければ欄は空で、本文は全文。 */
function frontMatterOf(text: string): FrontMatter {
  const lines = text.split("\n").map((line) => line.replace(/\r$/, ""))
  const closing = lines[0] === FENCE ? lines.indexOf(FENCE, 1) : -1
  if (closing === -1) {
    return { fields: new Map(), body: text }
  }
  const pairs = uniqueBy(
    headPairsOf(lines.slice(1, closing)).filter((pair) => pair.value !== ""),
    (pair) => pair.path,
  )
  return {
    fields: new Map(pairs.map((pair) => [pair.path, pair.value])),
    body: lines
      .slice(closing + 1)
      .join("\n")
      .replace(/^\n+/, ""),
  }
}

/** 字下げの無い行は鍵そのもの、字下げした行は直前の値の無い鍵（`metadata:` など）の下の鍵として読む。 */
function headPairsOf(lines: readonly string[]): readonly HeadPair[] {
  return lines.reduce<{ readonly parent?: string; readonly pairs: readonly HeadPair[] }>(
    (state, line) => {
      const match = HEAD_PAIR.exec(line)
      if (match === null) {
        return state
      }
      const [, indent = "", key = "", rawValue = ""] = match
      const value = unquote(rawValue.trim())
      if (indent === "") {
        return {
          ...(value === "" ? { parent: key } : {}),
          pairs: [...state.pairs, { path: key, value }],
        }
      }
      return state.parent === undefined
        ? state
        : { ...state, pairs: [...state.pairs, { path: `${state.parent}.${key}`, value }] }
    },
    { pairs: [] },
  ).pairs
}

function unquote(value: string): string {
  const quoted = /^"(.*)"$/.exec(value) ?? /^'(.*)'$/.exec(value)
  return quoted?.[1] ?? value
}

function autoMemoryTypeOf(raw?: string): AutoMemoryType {
  if (raw === undefined) {
    return { kind: "none" }
  }
  const known = AUTO_MEMORY_TYPE_VALUES.find((value) => value === raw)
  return known === undefined ? { kind: "other", raw } : { kind: "known", value: known }
}
