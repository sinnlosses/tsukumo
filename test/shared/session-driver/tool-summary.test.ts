import { describe, expect, it } from "vitest"

import {
  summarizeToolInput,
  toolInputText,
} from "../../../src/shared/session-driver/tool-summary.ts"

describe("summarizeToolInput", () => {
  it("Bash はコマンドを出す", () => {
    expect(summarizeToolInput("Bash", { command: "echo dummy" })).toBe("echo dummy")
  })

  it("複数行の入力は改行を空白に畳んで1行にする", () => {
    expect(summarizeToolInput("Bash", { command: "echo one &&\n  echo two\r\necho three" })).toBe(
      "echo one && echo two echo three",
    )
  })

  it("Edit はファイルパスを出す", () => {
    expect(
      summarizeToolInput("Edit", {
        file_path: "/tmp/dummy.txt",
        old_string: "a",
        new_string: "b",
      }),
    ).toBe("/tmp/dummy.txt")
  })

  it("未知のツールは入力の最初の文字列値を出す", () => {
    expect(summarizeToolInput("MysteryTool", { note: "ダミーの説明", count: 3 })).toBe(
      "ダミーの説明",
    )
  })

  it("120文字を超えたら切り詰める（入力の全文は出さない）", () => {
    const long = "a".repeat(200)

    const summary = summarizeToolInput("Bash", { command: long })

    expect(summary.length).toBeLessThan(long.length)
    expect(summary.endsWith("…")).toBe(true)
  })

  it("要約に使わないフィールドの値は混ざらない", () => {
    const summary = summarizeToolInput("Bash", { command: "echo dummy", secret: "内緒" })

    expect(summary).not.toContain("内緒")
  })

  it("入力がオブジェクトの形でないときは空文字", () => {
    expect(summarizeToolInput("Bash", "echo dummy")).toBe("")
    expect(summarizeToolInput("Bash", undefined)).toBe("")
  })
})

describe("summarizeToolInput（作業ディレクトリを基準に対象のパスを外す）", () => {
  it("基準の下のファイルパスは、基準を外した相対パスにする", () => {
    expect(summarizeToolInput("Read", { file_path: "/架空/作業/src/a.ts" }, "/架空/作業")).toBe(
      "src/a.ts",
    )
  })

  it("基準の末尾に / があっても同じ相対パスにする", () => {
    expect(summarizeToolInput("Edit", { file_path: "/架空/作業/src/a.ts" }, "/架空/作業/")).toBe(
      "src/a.ts",
    )
  })

  it("基準の外と基準そのもののパスは絶対パスのまま", () => {
    expect(summarizeToolInput("Write", { file_path: "/架空/外/a.ts" }, "/架空/作業")).toBe(
      "/架空/外/a.ts",
    )
    expect(summarizeToolInput("Read", { file_path: "/架空/作業" }, "/架空/作業")).toBe("/架空/作業")
  })

  it("前方一致だけが同じ別のディレクトリは相対にしない", () => {
    expect(summarizeToolInput("Read", { file_path: "/a/bc/x" }, "/a/b")).toBe("/a/bc/x")
  })

  it("Bash のコマンドは基準の下のパスを含んでも書き換えない", () => {
    expect(summarizeToolInput("Bash", { command: "cat /架空/作業/a.ts" }, "/架空/作業")).toBe(
      "cat /架空/作業/a.ts",
    )
  })
})

describe("toolInputText（同じ欄を切り詰めずに返す。帯の「実行中の手順の全文」用）", () => {
  it("120文字を超えても切り詰めない（summarizeToolInput とは違う）", () => {
    const long = "a".repeat(200)

    expect(toolInputText("Bash", { command: long })).toBe(long)
  })
})
