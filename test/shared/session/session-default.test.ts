import { describe, expect, it } from "vitest"

import { sessionContract } from "../../../src/shared/contract/session.ts"
import { isSessionDefaultPermissionMode } from "../../../src/shared/session/session-default.ts"

// 新しいセッションの既定
// （docs/requirements/claude-code-driving.md「モデルと許可モードの既定は、画面（帯の右端の歯車）から変えて覚えさせられる」
// / docs/architecture/screen-design.md「設定の配置先」）。
describe("既定に選べる許可モード", () => {
  it("「全部許す」は既定として受け付けない", () => {
    expect(isSessionDefaultPermissionMode("bypassPermissions")).toBe(false)
    expect(isSessionDefaultPermissionMode("plan")).toBe(true)
    expect(isSessionDefaultPermissionMode("no-such-mode")).toBe(false)
  })
})

/** `session.setSessionDefault` の入力として検証する（通らなければ undefined）。 */
function parseSessionDefault(value: unknown): unknown {
  const parsed = sessionContract.setSessionDefault["~orpc"].inputSchema?.safeParse(value)
  return parsed?.success === true ? parsed.data : undefined
}

describe("session.setSessionDefault コマンド", () => {
  it("モデル・effort・許可モード・図の既定・本文の組み方の組を受け付ける", () => {
    expect(
      parseSessionDefault({
        model: "sonnet",
        effort: "high",
        permissionMode: "plan",
        figurePreference: "text",
        reportBodyForm: "slides",
      }),
    ).toEqual({
      model: "sonnet",
      effort: "high",
      permissionMode: "plan",
      figurePreference: "text",
      reportBodyForm: "slides",
    })
  })

  it("変えた欄だけの組を受け付ける", () => {
    expect(parseSessionDefault({ permissionMode: "acceptEdits" })).toEqual({
      permissionMode: "acceptEdits",
    })
  })

  it("「全部許す」は境界で落とす（画面に選択肢が無いだけにしない）", () => {
    expect(
      parseSessionDefault({
        model: "sonnet",
        effort: "medium",
        permissionMode: "bypassPermissions",
        figurePreference: "chart",
      }),
    ).toBeUndefined()
  })

  it.each([
    [
      "知らないモデル名",
      {
        model: "no-such-model",
        effort: "medium",
        permissionMode: "auto",
        figurePreference: "chart",
      },
    ],
    [
      "知らない effort",
      {
        model: "sonnet",
        effort: "no-such-effort",
        permissionMode: "auto",
        figurePreference: "chart",
      },
    ],
    [
      "知らない figurePreference",
      { model: "sonnet", effort: "medium", permissionMode: "auto", figurePreference: "no-such" },
    ],
    ["知らない reportBodyForm", { reportBodyForm: "no-such" }],
  ])("%s は落とす", (_name, value) => {
    expect(parseSessionDefault(value)).toBeUndefined()
  })
})
