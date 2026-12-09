import { describe, expect, it } from "vitest"

import type { Host, HostResult, ViewNotice } from "../../../../src/server/host/core/host.ts"
import { sendViewNotice } from "../../../../src/server/host/core/view-notice.ts"

const TARGET = { url: "http://127.0.0.1:4321/", worktree: "fictional-worktree" }

function recordingHost(result: HostResult): {
  readonly host: Host
  readonly calls: readonly (readonly [string, ViewNotice])[]
} {
  const calls: (readonly [string, ViewNotice])[] = []
  return {
    host: {
      showView: () => Promise.reject(new Error("見せない")),
      openFile: () => Promise.reject(new Error("開かない")),
      noticeView: async (url, notice) => {
        calls.push([url, notice])
        return result
      },
    },
    calls,
  }
}

describe("sendViewNotice", () => {
  it.each([
    { event: "awaiting-answer", title: "答え待ち", urgent: true },
    { event: "failed", title: "失敗", urgent: true },
    { event: "done", title: "完了", urgent: false },
    { event: "stopped", title: "止めた", urgent: false },
  ] as const)(
    "$event は題「$title」・副題に作業ツリー名・urgent $urgent で送り先の URL へ1回上げる",
    async ({ event, title, urgent }) => {
      const { host, calls } = recordingHost({ kind: "ok" })

      expect(await sendViewNotice(host, TARGET, { kind: "raise", event })).toBe(true)
      expect(calls).toEqual([
        [TARGET.url, { kind: "raise", title, subtitle: TARGET.worktree, urgent }],
      ])
    },
  )

  it("clear は外す知らせを送り先の URL へ1回渡す", async () => {
    const { host, calls } = recordingHost({ kind: "ok" })

    expect(await sendViewNotice(host, TARGET, { kind: "clear" })).toBe(true)
    expect(calls).toEqual([[TARGET.url, { kind: "clear" }]])
  })

  it("ホストが出せなかったら false", async () => {
    const { host, calls } = recordingHost({ kind: "failed", reason: "cmux が無い" })

    expect(await sendViewNotice(host, TARGET, { kind: "raise", event: "done" })).toBe(false)
    expect(calls).toHaveLength(1)
  })

  it("noticeView を持たないホストでは何も呼ばずに true", async () => {
    const host: Host = {
      showView: () => Promise.reject(new Error("見せない")),
      openFile: () => Promise.reject(new Error("開かない")),
    }

    expect(await sendViewNotice(host, TARGET, { kind: "raise", event: "failed" })).toBe(true)
    expect(await sendViewNotice(host, TARGET, { kind: "clear" })).toBe(true)
  })
})
