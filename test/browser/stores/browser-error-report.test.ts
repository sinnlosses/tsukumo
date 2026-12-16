import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { reportBrowserError } from "../../../src/browser/stores/browser-error-report.ts"
import { useSession } from "../../../src/browser/stores/session.ts"
import { INITIAL_SESSION_STATE } from "../../../src/shared/session/session-state.ts"
import { putSession, type SentCommand } from "../session-store.ts"

/**
 * 送る内容だけを測る（`docs/architecture.md`「機能の中を分ける」）。画面は丸ごと描かない。
 */

function putRecordingSession(): SentCommand[] {
  const sent: SentCommand[] = []
  putSession(INITIAL_SESSION_STATE, (command) => {
    sent.push(command)
  })
  return sent
}

describe("reportBrowserError", () => {
  it("既知の `error.name` はそのまま運び、`message` はどの欄にも入らない", async () => {
    const sent = putRecordingSession()
    const error = new TypeError("画面に出た文面")

    reportBrowserError("render-failure", error)
    await flush()

    const [command] = sent
    expect(command?.procedure).toBe("diagnostic.reportBrowserError")
    expect(command).toMatchObject({ route: "render-failure", errorName: "TypeError" })
    expect(JSON.stringify(command)).not.toContain("画面に出た文面")
  })

  it("`message` が複数行でもフレームを拾い、ページと同じ出どころには束のファイル名を添える", async () => {
    const sent = putRecordingSession()
    const error = new Error("架空の1行目\n架空の2行目\n架空の3行目")
    error.stack = [
      "Error: 架空の1行目",
      "架空の2行目",
      "架空の3行目",
      `    at Speech (${window.location.origin}/markdown-renderer.js:12:34)`,
      "    at https://example.invalid/other.js:5:6",
    ].join("\n")

    reportBrowserError("render-failure", error)
    await flush()

    expect(sent[0]).toMatchObject({
      frames: [
        { origin: "bundle", line: 12, column: 34, file: "markdown-renderer.js" },
        { origin: "other", line: 5, column: 6 },
      ],
    })
    expect(JSON.stringify(sent[0])).not.toContain("架空の2行目")
  })

  it("部品の並びからは識別子の形の部品名だけを、落ちた部品から順に運ぶ", async () => {
    const sent = putRecordingSession()
    const componentStack = [
      "",
      `    at SpeechBubble (${window.location.origin}/main.js:1:2)`,
      "    at div",
      "    at 架空の名前",
      `    at ScreenBoundary (${window.location.origin}/main.js:3:4)`,
    ].join("\n")

    reportBrowserError("render-failure", new Error("架空のエラー"), componentStack)
    await flush()

    expect(sent[0]).toMatchObject({ components: ["SpeechBubble", "ScreenBoundary"] })
  })

  it("知らない名前は `other` に写す", async () => {
    const sent = putRecordingSession()
    const error = { name: "架空のエラー" } as const
    Object.setPrototypeOf(error, Error.prototype)

    reportBrowserError("onerror", error)
    await flush()

    expect(sent[0]).toMatchObject({ errorName: "other" })
  })

  it("`Error` でない値（文字列で reject されたなど）も `other` として送る", async () => {
    const sent = putRecordingSession()

    reportBrowserError("unhandledrejection", "文字列で reject された")
    await flush()

    expect(sent[0]).toMatchObject({ errorName: "other", frames: [] })
  })

  it("`window` の `error` で `error` が `null` の通知（ResizeObserver のループなど）は送らない", async () => {
    const sent = putRecordingSession()

    reportBrowserError("onerror", null)
    await flush()

    expect(sent).toHaveLength(0)
  })

  it("`unhandledrejection` と描画の失敗は、`error` が `null` でも送る", async () => {
    const sent = putRecordingSession()

    reportBrowserError("unhandledrejection", null)
    reportBrowserError("render-failure", null)
    await flush()

    expect(sent).toHaveLength(2)
    expect(sent[0]).toMatchObject({ route: "unhandledrejection", errorName: "other", frames: [] })
    expect(sent[1]).toMatchObject({ route: "render-failure", errorName: "other", frames: [] })
  })

  it("送信が失敗しても例外を投げない", async () => {
    putSession(INITIAL_SESSION_STATE, () => Promise.reject(new Error("架空の送信失敗")))

    expect(() => {
      reportBrowserError("onerror", new Error("架空のエラー"))
    }).not.toThrow()
    await flush()
  })

  it("接続が無いときは送らずに捨て、例外を投げない", async () => {
    putSession(INITIAL_SESSION_STATE)
    act(() => {
      useSession.getState().attachSocket(undefined)
    })

    expect(() => {
      reportBrowserError("onerror", new Error("架空のエラー"))
    }).not.toThrow()
    await flush()
  })
})

/** コマンドの送り先は非同期なので、送られたことを確かめる前に1回イベントループを譲る。 */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}
