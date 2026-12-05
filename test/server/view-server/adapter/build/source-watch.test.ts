import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"

import { describe, expect, it, vi } from "vitest"

import { watchSource } from "../../../../../src/server/view-server/adapter/build/source-watch.ts"

// まとめの間より十分に長く待ち、遅れて届く知らせも数に入れる。
const QUIET_MILLISECONDS = 1_000

describe("watchSource", () => {
  it("下の階層のファイルを続けて書いても、知らせは1回にまとまる", async () => {
    const root = await sourceTree()
    const onChange = vi.fn<() => void>()
    const watch = watchSource(root, { onChange, onError: () => {} })

    await writeFile(join(root, "components", "a.tsx"), "export const a = 1\n")
    await writeFile(join(root, "components", "b.tsx"), "export const b = 1\n")
    await writeFile(join(root, "main.tsx"), "export const edited = true\n")
    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalled()
    })
    await delay(QUIET_MILLISECONDS)
    watch.close()

    expect(onChange).toHaveBeenCalledTimes(1)
  })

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

async function sourceTree(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "tsukumo-source-watch-"))
  await mkdir(join(root, "components"))
  await writeFile(join(root, "main.tsx"), "export const edited = false\n")
  return root
}
