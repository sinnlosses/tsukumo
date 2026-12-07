// E2E のファイルの冒頭の定型の行（流れ・場面・残す理由）を読み、シナリオの一覧の文書に書き出す純粋関数。

import { chunk, takeWhile } from "remeda"

import { rewriteBetweenMarks } from "./marked-table.ts"

/** シナリオ1つ。値の1要素目がラベルの行、2要素目からが継続の行。 */
export type E2eScenario = {
  readonly flow: readonly string[]
  readonly scene: readonly string[]
  readonly reason: readonly string[]
}

/** E2E のファイル1つ（リポジトリの根からのパス）と、その冒頭の定型の行から読んだシナリオ。 */
export type E2eScenarioFile = { readonly path: string; readonly scenarios: readonly E2eScenario[] }

export const E2E_SCENARIO_LIST_START = "<!-- e2e-scenario-list:start -->"
export const E2E_SCENARIO_LIST_END = "<!-- e2e-scenario-list:end -->"

/** ラベルの表。並びが1組の中の順で、読む側と書く側の両方がこれだけを見る。 */
const FIELDS = [
  { key: "flow", label: "流れ" },
  { key: "scene", label: "場面" },
  { key: "reason", label: "残す理由" },
] as const satisfies readonly { readonly key: keyof E2eScenario; readonly label: string }[]

type HeaderEntry = { readonly key: keyof E2eScenario; readonly values: readonly string[] }

type HeaderLine =
  | { readonly kind: "label"; readonly key: keyof E2eScenario; readonly value: string }
  | { readonly kind: "continuation"; readonly value: string }
  | { readonly kind: "other" }

const CONTINUATION_PREFIX = "//   "

/**
 * 最初の `// 流れ: ` の行から、ラベルの行か継続の行が続くかぎりを定型の行として読む。
 * 組の欠け・順違い・空の値・定型の行の無いものは空。
 */
export function readE2eScenarios(source: string): readonly E2eScenario[] {
  const lines = source.split("\n").map(headerLineOf)
  const start = lines.findIndex((line) => line.kind === "label" && line.key === FIELDS[0].key)
  if (start < 0) {
    return []
  }
  const header = takeWhile(lines.slice(start), (line) => line.kind !== "other")
  const entries = header.reduce<readonly HeaderEntry[]>((read, line) => {
    if (line.kind === "label") {
      return [...read, { key: line.key, values: [line.value] }]
    }
    const last = read.at(-1)
    return last === undefined || line.kind !== "continuation"
      ? read
      : [...read.slice(0, -1), { ...last, values: [...last.values, line.value] }]
  }, [])
  const wellFormed =
    entries.length % FIELDS.length === 0 &&
    entries.every(
      ({ key, values }, index) =>
        key === FIELDS[index % FIELDS.length]?.key && values.every((value) => value !== ""),
    )
  return wellFormed ? chunk(entries, FIELDS.length).map(scenarioOf) : []
}

/** 印に挟まれた範囲を、ファイルのパスの箇条とその下の流れ・場面・残す理由の箇条に書き直す。印が無ければ変えない。 */
export function rewriteE2eScenarioList(text: string, files: readonly E2eScenarioFile[]): string {
  const body = files
    .flatMap(({ path, scenarios }) =>
      scenarios.flatMap((scenario) => [
        `- \`${path}\``,
        ...FIELDS.flatMap(({ key, label }) => {
          const [first, ...rest] = scenario[key]
          return [`  - ${label}: ${first ?? ""}`, ...rest.map((line) => `    ${line}`)]
        }),
      ]),
    )
    .join("\n")
  return rewriteBetweenMarks(
    text,
    { start: E2E_SCENARIO_LIST_START, end: E2E_SCENARIO_LIST_END },
    body,
  )
}

function headerLineOf(line: string): HeaderLine {
  const field = FIELDS.find(({ label }) => line.startsWith(`// ${label}:`))
  if (field !== undefined) {
    return { kind: "label", key: field.key, value: line.slice(`// ${field.label}:`.length).trim() }
  }
  const continuation = line.slice(CONTINUATION_PREFIX.length).trim()
  return line.startsWith(CONTINUATION_PREFIX) && continuation !== ""
    ? { kind: "continuation", value: continuation }
    : { kind: "other" }
}

function scenarioOf(group: readonly HeaderEntry[]): E2eScenario {
  return {
    flow: valuesOf(group, "flow"),
    scene: valuesOf(group, "scene"),
    reason: valuesOf(group, "reason"),
  }
}

function valuesOf(group: readonly HeaderEntry[], key: keyof E2eScenario): readonly string[] {
  return group.find((entry) => entry.key === key)?.values ?? []
}
