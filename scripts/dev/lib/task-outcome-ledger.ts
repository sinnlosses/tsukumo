// タスクの台帳（月ごとの JSONL）から、地図の作り手へ渡す成果の入力を作る。台帳の形を知るのはこのファイルだけ。
// 台帳が無い・読めない・受け入れの回の記録が無いときは入力なし（undefined）で返し、例外にしない。

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

export type OutcomeInput = {
  readonly since: string
  readonly tasks: readonly { readonly id: string; readonly rounds: number }[]
}

const ACCEPT_ROUND_EVENT = "accept_round"

type AcceptRound = { readonly task: string; readonly round: number; readonly t: string }

/** 台帳のディレクトリから成果の入力を作る。入力にできる記録が無ければ undefined。 */
export function readOutcomeInput(ledgerDirectory: string): OutcomeInput | undefined {
  const rounds = readAcceptRounds(ledgerDirectory)
  if (rounds.length === 0) {
    return undefined
  }
  const maxRoundByTask = new Map<string, number>()
  let since = rounds[0]?.t ?? ""
  for (const row of rounds) {
    maxRoundByTask.set(row.task, Math.max(maxRoundByTask.get(row.task) ?? 0, row.round))
    if (row.t < since) {
      since = row.t
    }
  }
  const tasks = [...maxRoundByTask]
    .map(([id, taskRounds]) => ({ id, rounds: taskRounds }))
    .toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return { since, tasks }
}

function readAcceptRounds(ledgerDirectory: string): AcceptRound[] {
  let names: string[]
  try {
    names = readdirSync(ledgerDirectory).filter((name) => name.endsWith(".jsonl"))
  } catch {
    return []
  }
  const rows: AcceptRound[] = []
  for (const name of names) {
    let text: string
    try {
      text = readFileSync(join(ledgerDirectory, name), "utf8")
    } catch {
      continue
    }
    for (const line of text.split("\n")) {
      rows.push(...parseAcceptRound(line))
    }
  }
  return rows
}

/** 受け入れの回の行なら1件、それ以外は空。 */
function parseAcceptRound(line: string): AcceptRound[] {
  if (line.trim() === "") {
    return []
  }
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    return []
  }
  if (typeof value !== "object" || value === null) {
    return []
  }
  const record = value as Record<string, unknown>
  const { event, task, round, t } = record
  if (
    event === ACCEPT_ROUND_EVENT &&
    typeof task === "string" &&
    typeof round === "number" &&
    Number.isInteger(round) &&
    typeof t === "string"
  ) {
    return [{ task, round, t }]
  }
  return []
}
