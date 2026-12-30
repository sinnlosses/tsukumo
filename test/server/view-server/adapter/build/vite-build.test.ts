import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { readUiBundle } from "../../../../../src/server/view-server/adapter/build/bundle.ts"
import { runViteBuild } from "../../../../../src/server/view-server/adapter/build/vite-build.ts"

// `vite build` を実際に起こす。src/browser/ を壊さず、一時ディレクトリに書いた入口ファイルで失敗の側を確かめる。

describe("runViteBuild", () => {
  it("入口の無い配置先を渡すと、入口を解決できなかったことを理由として返す", async () => {
    const failure = await runViteBuild("/tmp/tsukumo-does-not-exist", await temporaryDir())

    expect(failure?.reason).toContain("main.tsx")
  })

  it("構文エラーの入口を渡すと、vite のエラー文を色とスタックを除いて理由として返す", async () => {
    const sourceDir = await temporaryDir()
    await writeFile(join(sourceDir, "main.tsx"), "export const broken = (\n")

    const reason = (await runViteBuild(sourceDir, await temporaryDir()))?.reason ?? ""

    expect(reason).toMatch(/main\.tsx:\d+:\d+/)
    expect(reason).not.toContain("\u001b[")
    expect(reason).not.toMatch(/^\s+at /m)
  })

  it("解決できないフォントを持つ CSS と構文エラーのファイルを読むと、フォントの警告を含まない理由を返す", async () => {
    const sourceDir = await temporaryDir()
    await writeFile(join(sourceDir, "main.tsx"), 'import "./style.css"\nimport "./broken.ts"\n')
    await writeFile(
      join(sourceDir, "style.css"),
      '@font-face { font-family: x; src: url("./missing-font.woff2") format("woff2"); }\n',
    )
    await writeFile(join(sourceDir, "broken.ts"), "export const broken = (\n")

    const reason = (await runViteBuild(sourceDir, await temporaryDir()))?.reason ?? ""

    expect(reason).not.toContain("missing-font.woff2")
    expect(reason).toContain("broken.ts")
    expect(reason).toContain("Unexpected token")
  })

  it("CSS を持たない入口は組み立てが通っても対が揃わず、出し先を読むと対が無いことを理由として返す", async () => {
    const sourceDir = await temporaryDir()
    const outDir = await temporaryDir()
    await writeFile(join(sourceDir, "main.tsx"), "export const value = 1\n")

    expect(await runViteBuild(sourceDir, outDir)).toBeUndefined()
    const read = await readUiBundle(outDir)

    expect(read.kind).toBe("missing")
    expect(read.kind === "ok" ? "" : read.reason).toContain("対")
  })
})

/** 出し先と、壊れた入口の配置先。リポジトリの dist/browser/ を汚さないために分ける。 */
function temporaryDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "tsukumo-vite-build-"))
}
