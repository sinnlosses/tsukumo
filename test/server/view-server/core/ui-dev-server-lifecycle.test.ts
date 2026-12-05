import { describe, expect, it } from "vitest"

import type { SourceFingerprint } from "../../../../src/server/view-server/core/source-drift.ts"
import {
  stepUiDevServerLifecycle,
  type UiDevServerLifecycle,
} from "../../../../src/server/view-server/core/ui-dev-server-lifecycle.ts"

type FakeServer = { readonly name: string }

const SERVER: FakeServer = { name: "架空の開発サーバ" }

const STARTUP_BROWSER: SourceFingerprint = { kind: "known", hash: "browser-at-startup" }
const EDITED_BROWSER: SourceFingerprint = { kind: "known", hash: "browser-edited" }
const STARTUP_SERVER: SourceFingerprint = { kind: "known", hash: "server-at-startup" }
const EDITED_SERVER: SourceFingerprint = { kind: "known", hash: "server-edited" }
const UNAVAILABLE: SourceFingerprint = { kind: "unavailable" }

type Sources = { readonly browser: SourceFingerprint; readonly server: SourceFingerprint }

const AT_STARTUP: Sources = { browser: STARTUP_BROWSER, server: STARTUP_SERVER }

const DORMANT: UiDevServerLifecycle<FakeServer> = { kind: "dormant", heldNoticeShown: false }

function browserChanged(now: Sources) {
  return { kind: "browser-source-changed", atStartup: AT_STARTUP, now } as const
}

describe("stepUiDevServerLifecycle", () => {
  it("未起動で、ブラウザ側の中身が起動時と同じ（touch・同じ内容の書き戻し）なら起こさない", () => {
    expect(stepUiDevServerLifecycle(DORMANT, browserChanged(AT_STARTUP))).toEqual({
      next: DORMANT,
      effect: { kind: "none" },
    })
  })

  it.each([
    ["ブラウザ側が変わり、サーバ側が同じ", { browser: EDITED_BROWSER, server: STARTUP_SERVER }],
    ["ブラウザ側の今の指紋が取れない", { browser: UNAVAILABLE, server: STARTUP_SERVER }],
    ["サーバ側の今の指紋が取れない", { browser: EDITED_BROWSER, server: UNAVAILABLE }],
  ] as const)("未起動で、%s なら起こし始める", (_, now) => {
    expect(stepUiDevServerLifecycle(DORMANT, browserChanged(now))).toEqual({
      next: { kind: "starting" },
      effect: { kind: "start" },
    })
  })

  it("未起動で、サーバ側も変わっていたら起こさず、知らせるのは最初の1回だけ", () => {
    const now = { browser: EDITED_BROWSER, server: EDITED_SERVER }

    const first = stepUiDevServerLifecycle(DORMANT, browserChanged(now))
    const second = stepUiDevServerLifecycle(first.next, browserChanged(now))

    expect(first).toEqual({
      next: { kind: "dormant", heldNoticeShown: true },
      effect: { kind: "notice-held" },
    })
    expect(second).toEqual({
      next: { kind: "dormant", heldNoticeShown: true },
      effect: { kind: "none" },
    })
  })

  it("起動中にブラウザ側が変わっても、起動を重ねない", () => {
    expect(
      stepUiDevServerLifecycle<FakeServer>(
        { kind: "starting" },
        browserChanged({ browser: EDITED_BROWSER, server: STARTUP_SERVER }),
      ),
    ).toEqual({ next: { kind: "starting" }, effect: { kind: "none" } })
  })

  it("起動が済んだら稼働にして、ページを読み込み直させる", () => {
    expect(
      stepUiDevServerLifecycle<FakeServer>(
        { kind: "starting" },
        { kind: "start-succeeded", server: SERVER },
      ),
    ).toEqual({ next: { kind: "running", server: SERVER }, effect: { kind: "reload" } })
  })

  it("起動に失敗したら停止にして、理由を知らせる", () => {
    expect(
      stepUiDevServerLifecycle<FakeServer>(
        { kind: "starting" },
        { kind: "start-failed", reason: "架空の理由" },
      ),
    ).toEqual({
      next: { kind: "retired" },
      effect: { kind: "notice-start-failed", reason: "架空の理由" },
    })
  })

  it("稼働中にサーバ側が変わったら停止にして、その開発サーバを下ろす", () => {
    expect(
      stepUiDevServerLifecycle<FakeServer>(
        { kind: "running", server: SERVER },
        { kind: "server-source-changed" },
      ),
    ).toEqual({ next: { kind: "retired" }, effect: { kind: "retire", server: SERVER } })
  })

  it("停止のあとは、ブラウザ側が変わっても起こし直さない", () => {
    expect(
      stepUiDevServerLifecycle<FakeServer>(
        { kind: "retired" },
        browserChanged({ browser: EDITED_BROWSER, server: STARTUP_SERVER }),
      ),
    ).toEqual({ next: { kind: "retired" }, effect: { kind: "none" } })
  })
})
