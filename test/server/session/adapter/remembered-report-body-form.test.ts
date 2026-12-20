import { writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  readRememberedSessionDefault,
  writeRememberedSessionDefault,
} from "../../../../src/server/session/adapter/remembered-default.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("remembered-report-body-form")

function statePath(): string {
  return join(dir(), "state.json")
}

const FOUR_FIELDS = {
  model: "sonnet",
  effort: "high",
  permissionMode: "plan",
  figurePreference: "text",
} as const

// 本文の組み方（ADR 0159 論点1）。欄が無い・知らない値は、その欄だけ `sections` に畳む。
describe("readRememberedSessionDefault の本文の組み方", () => {
  it.each([
    ["欄の無い古い state.json", FOUR_FIELDS],
    ["知らない値", { ...FOUR_FIELDS, reportBodyForm: "carousel" }],
  ])("%sは本文の組み方だけ sections に落ち、ほかの4欄は読んだ値のまま", (_label, written) => {
    writeFileSync(statePath(), JSON.stringify({ sessionDefault: written }))

    expect(readRememberedSessionDefault(statePath())).toEqual({
      ...FOUR_FIELDS,
      reportBodyForm: "sections",
    })
  })

  it("書いた slides を読み戻せる", () => {
    writeRememberedSessionDefault({ ...FOUR_FIELDS, reportBodyForm: "slides" }, statePath())

    expect(readRememberedSessionDefault(statePath()).reportBodyForm).toBe("slides")
  })
})
