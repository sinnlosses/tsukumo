import { describe, expect, test, vi } from "vitest"

import { showHubView } from "../../../scripts/hub/show-hub.ts"
import type {
  Host,
  HostResult,
  ShowViewResult,
  ViewPresence,
} from "../../../src/server/host/core/host.ts"

const URL_WITH_KEY = "http://127.0.0.1:51234/room-grid?t=架空の鍵"

/** `presence`・`brought` を省くと、その手段を持たない（問えない・名指せないホスト）。 */
function shownTab(answers: {
  readonly presence?: ViewPresence
  readonly brought?: HostResult
}): ShowViewResult {
  const { presence, brought } = answers
  return {
    kind: "ok",
    close: () => Promise.resolve({ kind: "ok" }),
    ...(presence === undefined ? {} : { checkShown: () => Promise.resolve(presence) }),
    ...(brought === undefined ? {} : { bringToFront: () => Promise.resolve(brought) }),
  }
}

function hostOpening(result: ShowViewResult) {
  return { showView: vi.fn<Host["showView"]>(() => Promise.resolve(result)) }
}

describe("showHubView", () => {
  test("前に見せたタブが見えていて前に出せれば、開き直さずに同じ結果を返す", async () => {
    const shown = shownTab({ presence: { kind: "shown" }, brought: { kind: "ok" } })
    const host = hostOpening({ kind: "failed", reason: "呼ばれない" })

    const result = await showHubView(shown, host, URL_WITH_KEY)

    expect(host.showView).not.toHaveBeenCalled()
    expect(result.shown).toBe(shown)
    expect(result.line).toContain("前に出した")
  })

  test.each([
    ["タブが無い", shownTab({ presence: { kind: "gone" }, brought: { kind: "ok" } })],
    [
      "有無を問えなかった",
      shownTab({ presence: { kind: "failed", reason: "架空" }, brought: { kind: "ok" } }),
    ],
    [
      "前に出せなかった",
      shownTab({ presence: { kind: "shown" }, brought: { kind: "failed", reason: "架空" } }),
    ],
    ["問えないホスト（browser）", shownTab({})],
    ["前に見せられなかった", { kind: "failed", reason: "架空" } satisfies ShowViewResult],
  ])("%s なら showView で開き直し、その結果に差し替える", async (_name, shown) => {
    const reopened = shownTab({})
    const host = hostOpening(reopened)

    const result = await showHubView(shown, host, URL_WITH_KEY)

    expect(host.showView).toHaveBeenCalledWith(URL_WITH_KEY)
    expect(result.shown).toBe(reopened)
  })

  test("開き直せなければ、理由と URL の行を返す", async () => {
    const host = hostOpening({ kind: "failed", reason: "ホストが none なので開かない" })

    const result = await showHubView(shownTab({}), host, URL_WITH_KEY)

    expect(result.line).toContain("ホストが none なので開かない")
    expect(result.line).toContain(URL_WITH_KEY)
  })
})
