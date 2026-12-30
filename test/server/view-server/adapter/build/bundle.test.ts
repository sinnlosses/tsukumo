import { createHash } from "node:crypto"
import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { beforeAll, describe, expect, it } from "vitest"

import {
  buildUiBundle,
  builtUiDir,
  readUiBundle,
} from "../../../../../src/server/view-server/adapter/build/bundle.ts"

// `vite build` を実際に起こす統合的なテスト。src/browser/ が壊れていないことも合わせて確かめる
// （本物のリポジトリのファイルを対象にする。CLI 起動を最後までしない別のテストと
// 同じ考え方で、ここは「組み立てられるか」「置いたものを読めるか」までを見る）。
//
// 出し先は一時ディレクトリに取る（実物の dist/browser/ は書き換えない）。同じ `dist/browser/`
// を CLI 起動時に読む別のテストと並んで走ると、書き直している最中を読んで落ちる。

// 組み立てに数秒かかるので、読むだけの4件で1回の成果物を使う。
let builtDir: string
let built: Awaited<ReturnType<typeof buildUiBundle>>

beforeAll(async () => {
  builtDir = await temporaryDir()
  built = await buildUiBundle(builtDir)
})

describe("buildUiBundle", () => {
  it("src/browser/ を JS と CSS の1組にまとめ、指定した出し先に置く", () => {
    const result = built

    expect(result.kind).toBe("ok")
    expect(result.kind === "ok" ? result.bundle.uiScript.length : 0).toBeGreaterThan(0)
    expect(result.kind === "ok" ? result.bundle.styleSheet.length : 0).toBeGreaterThan(0)
  })

  it("入口から import() で分けたチャンクを、入口かほかのチャンクが import する名前のまま持つ", () => {
    const result = built
    const scripts =
      result.kind === "ok"
        ? [result.bundle.uiScript, ...result.bundle.chunks.values()].map((script) =>
            script.toString("utf8"),
          )
        : []
    const chunkNames = result.kind === "ok" ? [...result.bundle.chunks.keys()] : []

    expect(chunkNames.length).toBeGreaterThan(0)
    for (const name of chunkNames) {
      expect(scripts.some((script) => script.includes(`./${name}`))).toBe(true)
    }
  })

  it("CSS Modules の class 名が、CSS の選択子と JS の対応表に同じ綴りで入っている", () => {
    const result = built

    // `layout-grid` は
    // `components/page/conversation/components/conversation-layout/conversation-layout.module.css`
    // の class。組み立てるとハッシュ付きの名前になる。
    const selector = /\.(_?layout-grid_[\w-]+)/.exec(
      result.kind === "ok" ? result.bundle.styleSheet.toString("utf8") : "",
    )
    const hashedName = selector?.[1] ?? "（CSS に layout-grid の選択子が無い）"
    // minify した JS は文字列をバッククォートで書くことがある（`"` 固定では見つからない）。
    expect(result.kind === "ok" ? result.bundle.uiScript.toString("utf8") : "").toMatch(
      new RegExp(`["'\`]${hashedName}["'\`]`),
    )
  })

  it("styleSheet の最初の @layer が、Astryx と tsukumo の層の順の宣言になる", () => {
    const sheet = built.kind === "ok" ? built.bundle.styleSheet.toString("utf8") : ""
    const first = /@layer[^;{]*[;{]/.exec(sheet)?.[0] ?? "（CSS に @layer が無い）"

    expect(first.replaceAll(/\s*,\s*/g, ",")).toBe(
      "@layer reset,tsukumo-base,astryx-base,astryx-theme;",
    )
  })

  it("styleSheet に reset の層の塊があり、その中に reset.css の box-sizing: border-box が入っている", () => {
    const sheet = built.kind === "ok" ? built.bundle.styleSheet.toString("utf8") : ""

    expect(sheet).toMatch(/@layer\s+reset\s*\{[^}]*box-sizing:\s*border-box/)
  })

  it("styleSheet にブロックコメントが残らない", () => {
    const sheet = built.kind === "ok" ? built.bundle.styleSheet.toString("utf8") : "/*"

    expect(sheet).not.toContain("/*")
  })
})

describe("readUiBundle", () => {
  it("置いてある成果物を、組み立て直さずにそのまま読む", async () => {
    const read = await readUiBundle(builtDir)

    expect(read.kind).toBe("ok")
    expect(read.kind === "ok" ? read.bundle.uiScript : "").toEqual(
      built.kind === "ok" ? built.bundle.uiScript : "",
    )
    expect(read.kind === "ok" ? read.bundle.styleSheet : "").toEqual(
      built.kind === "ok" ? built.bundle.styleSheet : "",
    )
    expect(read.kind === "ok" ? read.bundle.chunks : new Map()).toEqual(
      built.kind === "ok" ? built.bundle.chunks : new Map([["（組み立てに失敗した）", ""]]),
    )
  })

  it("本文はディスクのバイト列のまま、etag は文字列で数えた値と同じ", async () => {
    const read = await readUiBundle(builtDir)
    const bundle = read.kind === "ok" ? read.bundle : undefined
    const onDisk = await readFile(join(builtDir, "ui.js"))

    expect(bundle?.uiScript.equals(onDisk)).toBe(true)

    const hash = createHash("sha1")
    for (const part of [
      onDisk.toString("utf8"),
      (await readFile(join(builtDir, "main.css"))).toString("utf8"),
      ...[...(bundle?.chunks ?? [])].flat().map((content) => content.toString("utf8")),
    ]) {
      hash.update(part).update("\0")
    }
    expect(bundle?.etag).toBe(`"${hash.digest("hex")}"`)
  })

  it("組み立てた直後は古くないと言う", async () => {
    const read = await readUiBundle(builtDir)

    expect(read.kind === "ok" ? read.outdated : true).toBe(false)
  })
})

describe("builtUiDir", () => {
  it("起こす場所に依らず、dist/browser を指す", () => {
    expect(builtUiDir().endsWith("/dist/browser")).toBe(true)
  })
})

/** 出し先。リポジトリの dist/browser/ を汚さないために分ける。 */
function temporaryDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "tsukumo-bundle-"))
}
