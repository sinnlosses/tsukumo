import { describe, expect, it } from "vitest"

import { pinToBackground } from "../../../../src/server/session-driver/core/background-delegation.ts"

describe("pinToBackground", () => {
  it("明示の false だけを許可つきで true にし、prompt は変えない", () => {
    expect(
      pinToBackground(
        "Agent",
        { description: "調べる", prompt: "手順", run_in_background: false },
        false,
      ),
    ).toEqual({
      kind: "rewrite",
      input: { description: "調べる", prompt: "手順", run_in_background: true },
      allow: true,
    })
  })

  it.each([
    ["run_in_background を省いた呼び出し", "Agent", { prompt: "手順" }, false],
    ["すでに true", "Agent", { prompt: "手順", run_in_background: true }, false],
    ["Agent 以外のツール", "Bash", { command: "ls" }, false],
    ["サブエージェント内の呼び出し", "Agent", { prompt: "手順", run_in_background: false }, true],
    ["入力がオブジェクトでない", "Agent", "文字列", false],
  ])("%s は書き換えない", (_name, toolName, toolInput, inSubagent) => {
    expect(pinToBackground(toolName, toolInput, inSubagent)).toEqual({ kind: "allow" })
  })
})
