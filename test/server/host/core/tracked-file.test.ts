import { describe, expect, it } from "vitest"

import type { HostResult } from "../../../../src/server/host/core/host.ts"
import { openTrackedFile } from "../../../../src/server/host/core/tracked-file.ts"

const TRACKED = ["docs/architecture/display.md", "src/cli.ts"]

function recordingOpen(result: HostResult): {
  readonly open: (path: string) => Promise<HostResult>
  readonly calls: readonly string[]
} {
  const calls: string[] = []
  return {
    open: async (path) => {
      calls.push(path)
      return result
    },
    calls,
  }
}

describe("openTrackedFile", () => {
  it("一覧にあるパスはホストへ1回渡し、開けたら true", async () => {
    const host = recordingOpen({ kind: "ok" })

    expect(
      await openTrackedFile("docs/architecture/display.md", async () => TRACKED, host.open),
    ).toBe(true)
    expect(host.calls).toEqual(["docs/architecture/display.md"])
  })

  it("一覧に無いパスではホストを呼ばず false", async () => {
    const host = recordingOpen({ kind: "ok" })

    expect(await openTrackedFile("/etc/passwd", async () => TRACKED, host.open)).toBe(false)
    expect(await openTrackedFile("--help", async () => TRACKED, host.open)).toBe(false)
    expect(host.calls).toEqual([])
  })

  it("ホストが開けなかったら false", async () => {
    const host = recordingOpen({ kind: "failed", reason: "ホストのコマンドが無い" })

    expect(await openTrackedFile("src/cli.ts", async () => TRACKED, host.open)).toBe(false)
    expect(host.calls).toEqual(["src/cli.ts"])
  })
})
