// `pnpm run format` が書き直す生成物の登録簿と、書き直しが要るかの判定。

import { entries } from "remeda"

import { PLAIN_WORDS } from "../../src/server/report/core/rules/plain-word.ts"
import {
  COUNT_LEDGERS,
  countLedgerPath,
  nextFloor,
  parseFloor,
  raisedTotal,
  renderFloor,
} from "../shared/count-ledger.ts"
import { readSourceTable } from "../shared/source-table.ts"
import { rewriteE2eScenarioList } from "./e2e-scenario-list.ts"
import {
  readFeatureEdgeGraph,
  rewriteFeatureEdgeGraph,
  rewriteFeatureEdgeTable,
} from "./feature-edge-table.ts"
import { rewriteFigureDecisionTables } from "./figure-decision-table.ts"
import { listIndexTargets } from "./lib/document-index-repository.ts"
import { readE2eScenarioFiles } from "./lib/e2e-scenario-list-repository.ts"
import { PLAIN_WORD_TABLE_PATHS, rewritePlainWordTable } from "./plain-word-table.ts"
import { themeTokenNameTargets } from "./theme-token-name.ts"

/** 書き先（リポジトリの根からの相対パス）と、その文書を書き直す純粋関数。 */
export type GeneratedTarget = { readonly path: string; readonly rewrite: (text: string) => string }

type GeneratedDocument = {
  readonly name: string
  readonly targets: (root: string) => readonly GeneratedTarget[]
}

const SEPARATOR_CELL = /^:?-{3,}:?$/u

/** 並びが書き直す順。後の行の `targets` は、前の行が書いたあとの文書から組む。 */
export const GENERATED_DOCUMENTS = [
  {
    name: "figure-decision-table",
    targets: () => [
      { path: "docs/architecture/display/block-criteria.md", rewrite: rewriteFigureDecisionTables },
    ],
  },
  {
    name: "feature-edge",
    targets: () => {
      const graph = readFeatureEdgeGraph()
      return [
        { path: "docs/architecture/server-feature.md", rewrite: rewriteFeatureEdgeTable },
        { path: "docs/guide/overview.md", rewrite: (text) => rewriteFeatureEdgeGraph(text, graph) },
      ]
    },
  },
  {
    name: "plain-word",
    targets: () =>
      entries(PLAIN_WORD_TABLE_PATHS).map(([stage, path]) => {
        const words = PLAIN_WORDS.filter((word) => word.stage === stage)
        return { path, rewrite: (text: string) => rewritePlainWordTable(text, words) }
      }),
  },
  {
    name: "e2e-scenario-list",
    targets: (root) => {
      const files = readE2eScenarioFiles(root)
      return [
        {
          path: "docs/architecture/testing/e2e-scenario-list.md",
          rewrite: (text) => rewriteE2eScenarioList(text, files),
        },
      ]
    },
  },
  { name: "document-index", targets: listIndexTargets },
  { name: "theme-token-name", targets: themeTokenNameTargets },
  {
    name: "count-ledger",
    targets: () => {
      const table = readSourceTable()
      return entries(COUNT_LEDGERS).map(([name, ledger]) => ({
        path: countLedgerPath(name),
        rewrite: (text: string) =>
          renderFloor(nextFloor(parseFloor(text), ledger.measure(table), raisedTotal(ledger))),
      }))
    },
  },
] as const satisfies readonly GeneratedDocument[]

/**
 * `rewritten` が `text` と同じ内容か。
 * `oxfmt` が表に入れる詰め物（セルの前後の空白と区切りの行の `-` の数）は差に数えない。
 */
export function isFresh(text: string, rewritten: string): boolean {
  return withoutTablePadding(text) === withoutTablePadding(rewritten)
}

function withoutTablePadding(text: string): string {
  return text
    .split("\n")
    .map((line) => (line.startsWith("|") ? withoutRowPadding(line) : line))
    .join("\n")
}

function withoutRowPadding(line: string): string {
  const cells = line
    .slice(1, line.lastIndexOf("|"))
    .split("|")
    .map((cell) => cell.trim())
  const normalized = cells.every((cell) => SEPARATOR_CELL.test(cell))
    ? cells.map(() => "---")
    : cells
  return `| ${normalized.join(" | ")} |`
}
