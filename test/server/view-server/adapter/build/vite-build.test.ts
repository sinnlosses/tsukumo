import { mkdtemp, readdir, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { readUiBundle } from "../../../../../src/server/view-server/adapter/build/bundle.ts"
import { runViteBuild } from "../../../../../src/server/view-server/adapter/build/vite-build.ts"

// `vite build` を実際に起こす。src/browser/ を壊さず、一時ディレクトリに書いた入口ファイルで失敗の側を確かめる。

describe("runViteBuild", () => {
  it("入口の無い配置先を渡すと、入口を解決できなかったことを理由として返す", async () => {
    const failure = await runViteBuild("room", "/tmp/tsukumo-does-not-exist", await temporaryDir())

    expect(failure?.reason).toContain("main.tsx")
  })

  it("構文エラーの入口を渡すと、vite のエラー文を色とスタックを除いて理由として返す", async () => {
    const sourceDir = await temporaryDir()
    await writeFile(join(sourceDir, "main.tsx"), "export const broken = (\n")

    const reason = (await runViteBuild("room", sourceDir, await temporaryDir()))?.reason ?? ""

    expect(reason).toMatch(/main\.tsx:\d+:\d+/)
    expect(reason).not.toContain("\u001b[")
    expect(reason).not.toMatch(/^\s+at /m)
  })

  it("CSS を持たない入口は組み立てが通っても対が揃わず、出し先を読むと対が無いことを理由として返す", async () => {
    const sourceDir = await temporaryDir()
    const outDir = await temporaryDir()
    await writeFile(join(sourceDir, "main.tsx"), "export const value = 1\n")

    expect(await runViteBuild("room", sourceDir, outDir)).toBeUndefined()
    const read = await readUiBundle("room", outDir)

    expect(read.kind).toBe("missing")
    expect(read.kind === "ok" ? "" : read.reason).toContain("対")
  })

  it("ハブの対象はハブの入口を組み、ハブの名前で出す", async () => {
    const sourceDir = await temporaryDir()
    const outDir = await temporaryDir()
    await writeFile(join(sourceDir, "hub.tsx"), 'import "./hub.css"\nexport const value = 1\n')
    await writeFile(join(sourceDir, "hub.css"), "body { margin: 0 }\n")

    expect(await runViteBuild("hub", sourceDir, outDir)).toBeUndefined()
    const read = await readUiBundle("hub", outDir)

    expect(read.kind).toBe("ok")
    expect(await readdir(outDir)).toEqual(expect.arrayContaining(["hub.js", "hub.css"]))
  })
})

/** 出し先と、壊れた入口の配置先。リポジトリの dist/browser/ を汚さないために分ける。 */
function temporaryDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "tsukumo-vite-build-"))
}
