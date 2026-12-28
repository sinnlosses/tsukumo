import { describe, expect, test } from "vitest"

import {
  hideHomeDirectory,
  readNamedPaths,
  readNightTaskRows,
} from "../../../../scripts/dev/lib/night-task-text.ts"

function statusRow(values: {
  readonly id: string
  readonly loopable?: string
  readonly readiness?: string
  readonly holder?: string
  readonly repository?: string
}): string {
  return [
    values.id,
    "todo",
    "sonnet",
    values.loopable ?? "Y",
    "-",
    values.readiness ?? "READY",
    values.holder ?? "-",
    `${values.id} の題`,
    values.repository ?? "-",
    "-",
  ].join("\t")
}

describe("readNightTaskRows", () => {
  test("loopable が Y の行だけを、着手できるもの・ほかのタスクを待つものの順に読む", () => {
    const status = [
      statusRow({ id: "T-1", readiness: "BLOCKED:T-2,T-9" }),
      statusRow({ id: "T-2" }),
      statusRow({ id: "T-3", loopable: "N" }),
      statusRow({ id: "T-4", loopable: "N", readiness: "BLOCKED:T-2" }),
      statusRow({ id: "T-5", readiness: "HOLD" }),
      statusRow({ id: "T-6", repository: "tsukumo-plugins" }),
      "---",
      "ready\t2",
    ].join("\n")

    expect(readNightTaskRows(status, "night")).toEqual([
      { id: "T-2", summary: "T-2 の題", waitsFor: [] },
      { id: "T-6", summary: "T-6 の題", workRepository: "tsukumo-plugins", waitsFor: [] },
      { id: "T-1", summary: "T-1 の題", waitsFor: ["T-2", "T-9"] },
    ])
  })

  test("この作業ツリーで着手済みの行は先頭に並び、ほかの作業ツリーの着手は読まない", () => {
    const status = [
      statusRow({ id: "T-1" }),
      statusRow({ id: "T-2", readiness: "CLAIMED", holder: "night 19m" }),
      statusRow({ id: "T-3", readiness: "CLAIMED", holder: "night-2 5m" }),
    ].join("\n")

    expect(readNightTaskRows(status, "night").map(({ id }) => id)).toEqual(["T-2", "T-1"])
  })
})

describe("readNamedPaths", () => {
  test("名指すファイルの箇条書きから、先頭のパスだけを読む", () => {
    const body = [
      "## やること",
      "- `src/outside.ts` を直す",
      "### 名指すファイル",
      "",
      "- `scripts/dev/`（`a.ts` を新しく置く）",
      "- `src/b.ts`",
      "",
      "## 完了条件",
      "- `src/after.ts`",
    ].join("\n")

    expect(readNamedPaths(body)).toEqual(["scripts/dev/", "src/b.ts"])
  })

  test("1行に並べたパスは、すべて読む", () => {
    expect(readNamedPaths("### 名指すファイル\n- `test/a/`・`test/b/`（`c.ts` を足す）")).toEqual([
      "test/a/",
      "test/b/",
    ])
  })

  test("見出しが無ければ空になる", () => {
    expect(readNamedPaths("## やること\n- `src/a.ts`")).toEqual([])
  })
})

test("ホームの絶対パスは、すべて ~ に置き換わる", () => {
  expect(hideHomeDirectory("/home/me/a と /home/me/b", "/home/me")).toBe("~/a と ~/b")
})
