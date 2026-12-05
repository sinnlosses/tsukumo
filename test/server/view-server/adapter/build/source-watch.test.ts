import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"

import { describe, expect, it, vi } from "vitest"

import { watchSource } from "../../../../../src/server/view-server/adapter/build/source-watch.ts"

// まとめの間より十分に長く待ち、遅れて届く知らせも数に入れる。
const QUIET_MILLISECONDS = 1_000
// 書き込みの間隔がまとめの間より短いと、知らせは永遠に出ない。
const PROBE_WAIT_MILLISECONDS = 600
const TEST_TIMEOUT_MILLISECONDS = 20_000

describe("watchSource", () => {
  it(
    "下の階層のファイルを続けて書いても、知らせは1回にまとまる",
    async () => {
      const root = await sourceTree()
      const onChange = vi.fn<() => void>()
      const watch = watchSource(root, { onChange, onError: () => {} })
      await waitUntilWatching(root, onChange)

      await writeFile(join(root, "components", "a.tsx"), "export const a = 1\n")
      await writeFile(join(root, "components", "b.tsx"), "export const b = 1\n")
      await writeFile(join(root, "main.tsx"), "export const edited = true\n")
      await vi.waitFor(() => {
        expect(onChange).toHaveBeenCalled()
      })
      await delay(QUIET_MILLISECONDS)
      watch.close()

      expect(onChange).toHaveBeenCalledTimes(1)
    },
    TEST_TIMEOUT_MILLISECONDS,
  )

  it("閉じたあとの変更は知らせない", async () => {
    const root = await sourceTree()
    const onChange = vi.fn<() => void>()
    const watch = watchSource(root, { onChange, onError: () => {} })

    watch.close()
    await writeFile(join(root, "main.tsx"), "export const edited = true\n")
    await delay(QUIET_MILLISECONDS)

    expect(onChange).not.toHaveBeenCalled()
  })
})

// 見張りの開始は非同期で、始まる前の書き込みは届かない。知らせが届くまで書き直し、届いたら数え直す。
async function waitUntilWatching(root: string, onChange: ReturnType<typeof vi.fn>): Promise<void> {
  let round = 0
  await vi.waitFor(
    async () => {
      round += 1
      await writeFile(join(root, "probe.tsx"), `export const probe = ${round}\n`)
      await delay(PROBE_WAIT_MILLISECONDS)
      expect(onChange).toHaveBeenCalled()
    },
    { timeout: 12_000, interval: 50 },
  )
  await delay(QUIET_MILLISECONDS)
  onChange.mockClear()
}

async function sourceTree(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "tsukumo-source-watch-"))
  await mkdir(join(root, "components"))
  await writeFile(join(root, "main.tsx"), "export const edited = false\n")
  return root
}
