import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { analyzeImports } from "../../scripts/dev/lib/module-graph.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { listSourceFiles } from "./source-file.ts"

const SHARED_DIRECTORY = "scripts/shared/"

// 値は、読み手の scripts/<用途>/ が2つ未満でも scripts/shared/ に残す理由。
const SINGLE_READER_SHARED_FILES = {
  "scripts/shared/feature-registry.ts":
    ".dependency-cruiser.cjs が require で読む lint の機能一覧の正典で、scripts/document/lib/ に置くと文書の生成器の部品に見える",
  "scripts/shared/source-table.ts":
    "規約のテストの globalSetup（test/architecture/source-table-setup.ts）と文書の生成器の両方が読む入力の表",
  "scripts/shared/source-walk.ts":
    "規約のテストの src/ の列挙（test/architecture/source-file.ts）と入力の表が共有する走査",
  "scripts/shared/count-ledger.ts":
    "門のテスト（test/architecture/count-ledger.test.ts）と文書の生成器の登録簿が同じ台帳の登録簿を読む",
  "scripts/shared/design-token-count.ts":
    "台帳の登録簿が使う計測関数で、門のテストと同じ側（test/）の鏡のテストも読む",
  "scripts/shared/raw-button-count.ts":
    "台帳の登録簿が使う計測関数で、門のテストと同じ側（test/）の鏡のテストも読む",
  "scripts/shared/session-addition.ts":
    "E2E の足場（test/e2e/scenario-open.ts）と画面の撮影の両方が、起こした tsukumo にセッションを加える口",
} as const satisfies Record<string, string>

const READERS = sharedFileReaders(readScriptSources())

describe("scripts/shared/ の配置", () => {
  it("どのファイルも、2つ以上の scripts/<用途>/ から読まれるか、許可表に理由つきで載る", () => {
    const offenders = [...READERS]
      .filter(
        ([path, directories]) => directories.size < 2 && !(path in SINGLE_READER_SHARED_FILES),
      )
      .map(([path, directories]) => `${path}（読み手: ${[...directories].join("・") || "なし"}）`)

    expect(
      offenders,
      "読み手の scripts/<用途>/ が1つなら scripts/<用途>/lib/ へ移す。shared/ に残すなら SINGLE_READER_SHARED_FILES に理由つきで足す",
    ).toEqual([])
  })

  it("許可表の行は実在し、いまも読み手の scripts/<用途>/ が2つ未満", () => {
    const stale = Object.keys(SINGLE_READER_SHARED_FILES).filter((path) => {
      const directories = READERS.get(path)
      return directories === undefined || directories.size >= 2
    })

    expect(
      stale,
      "消えたファイルと、読み手が2つ以上になったファイルの行は SINGLE_READER_SHARED_FILES から外す",
    ).toEqual([])
  })
})

function readScriptSources(): ReadonlyMap<string, string> {
  const root = `${REPOSITORY_ROOT}/scripts`
  return new Map(
    listSourceFiles(root, root, [".ts"]).map((path) => [
      `scripts/${path}`,
      readFileSync(`${root}/${path}`, "utf8"),
    ]),
  )
}

// scripts/shared/ のパス → shared/ の中の読み手を辿った先の scripts/<用途>/ の名前の集合。
function sharedFileReaders(
  sources: ReadonlyMap<string, string>,
): ReadonlyMap<string, ReadonlySet<string>> {
  const knownPaths = new Set(sources.keys())
  const edges = [...sources].flatMap(([reader, source]) =>
    analyzeImports(reader, source, knownPaths).paths.map((target) => ({ reader, target })),
  )
  const importersOf = (target: string): readonly string[] =>
    edges.filter((edge) => edge.target === target).map((edge) => edge.reader)
  return new Map(
    [...knownPaths]
      .filter((path) => path.startsWith(SHARED_DIRECTORY))
      .map((path) => [path, readerDirectories(path, importersOf)]),
  )
}

function readerDirectories(
  path: string,
  importersOf: (target: string) => readonly string[],
): ReadonlySet<string> {
  const directories = new Set<string>()
  const visited = new Set([path])
  const pending = [path]
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    for (const reader of importersOf(next)) {
      if (!reader.startsWith(SHARED_DIRECTORY)) {
        directories.add(reader.split("/")[1] ?? reader)
      } else if (!visited.has(reader)) {
        visited.add(reader)
        pending.push(reader)
      }
    }
  }
  return directories
}
