// 台帳の JSONL から成果の入力を作る手を、一時ディレクトリの作った値で検証する。

import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { afterEach, beforeEach, describe, expect, test } from "vitest"

import { readOutcomeInput } from "../../../../scripts/dev/lib/task-outcome-ledger.ts"

let directory = ""

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "task-outcome-ledger-"))
})

afterEach(() => {
  rmSync(directory, { recursive: true, force: true })
})

function row(event: string, task: string, round: number, t: string): string {
  return JSON.stringify({ event, task, round, t })
}

function write(name: string, lines: readonly string[]): void {
  writeFileSync(join(directory, name), `${lines.join("\n")}\n`)
}

describe("readOutcomeInput", () => {
  test("accept_round 以外の出来事を数えず、タスクごとに round の最大を取る", () => {
    write("2026-01.jsonl", [
      row("accept_round", "T-1", 1, "2026-01-05T00:00:00Z"),
      row("accept_round", "T-1", 3, "2026-01-06T00:00:00Z"),
      row("other_event", "T-2", 9, "2026-01-01T00:00:00Z"),
    ])
    expect(readOutcomeInput(directory)).toEqual({
      since: "2026-01-05T00:00:00Z",
      tasks: [{ id: "T-1", rounds: 3 }],
    })
  })

  test("since は月をまたいで最も早い t で、tasks は id の字の順", () => {
    write("2026-01.jsonl", [row("accept_round", "T-9", 1, "2026-01-20T00:00:00Z")])
    write("2026-02.jsonl", [
      row("accept_round", "T-10", 2, "2026-02-01T00:00:00Z"),
      row("accept_round", "T-2", 1, "2026-01-10T00:00:00Z"),
    ])
    expect(readOutcomeInput(directory)).toEqual({
      since: "2026-01-10T00:00:00Z",
      tasks: [
        { id: "T-10", rounds: 2 },
        { id: "T-2", rounds: 1 },
        { id: "T-9", rounds: 1 },
      ],
    })
  })

  test("壊れた行と欄の揃わない行を飛ばす", () => {
    write("2026-01.jsonl", [
      "not json",
      JSON.stringify({ event: "accept_round", task: "T-1", t: "2026-01-01T00:00:00Z" }),
      row("accept_round", "T-1", 2, "2026-01-02T00:00:00Z"),
    ])
    expect(readOutcomeInput(directory)?.tasks).toEqual([{ id: "T-1", rounds: 2 }])
  })

  test("ディレクトリが無いと undefined", () => {
    expect(readOutcomeInput(join(directory, "missing"))).toBeUndefined()
  })

  test("accept_round が1行も無いと undefined", () => {
    write("2026-01.jsonl", [row("other_event", "T-1", 1, "2026-01-01T00:00:00Z")])
    expect(readOutcomeInput(directory)).toBeUndefined()
  })
})
