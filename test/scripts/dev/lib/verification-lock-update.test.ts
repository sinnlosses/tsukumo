import { statSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { describe, expect, test } from "vitest"

import {
  type ExclusionOptions,
  occupyExclusion,
} from "../../../../scripts/dev/lib/verification-lock.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const STALE_MS = 2000

function shortOptions(): ExclusionOptions {
  return { waitLimitMs: 50, staleMs: STALE_MS, pollMs: 5, notify: () => undefined }
}

describe("occupyExclusion の更新", () => {
  const tempDir = useTempDir("verification-lock-update")
  const directory = () => join(tempDir(), "verification-lock")

  test("持っている間は更新時刻が書き直され、staleMs を超えても奪われない", async () => {
    const startedAt = Temporal.Now.instant().epochMilliseconds
    const first = await occupyExclusion(directory(), shortOptions())
    if (first.kind !== "occupied") {
      throw new Error("占有できなかった")
    }

    await sleep(STALE_MS * 1.5)
    const second = await occupyExclusion(directory(), shortOptions())

    expect(second.kind).toBe("timed-out")
    expect(statSync(directory()).mtimeMs).toBeGreaterThan(startedAt)
    first.release()
  }, 10_000)
})
