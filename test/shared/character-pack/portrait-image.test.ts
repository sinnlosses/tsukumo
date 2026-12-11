import { describe, expect, it } from "vitest"

import {
  MAX_PORTRAIT_BYTES,
  parsePortraitImage,
  portraitFileName,
} from "../../../src/shared/character-pack/portrait-image.ts"

// 素材は手で書いた架空の数バイト（実物の立ち絵は使わない）。先頭だけ各形式の署名を持つ。
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const PNG_BASE64 = PNG_SIGNATURE.toString("base64")
const GIF_BASE64 = Buffer.from("GIF89a").toString("base64")
const SVG_BASE64 = Buffer.from("<svg/>").toString("base64")
const TEXT_BASE64 = Buffer.from("not an image").toString("base64")
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf])

/** デコード後 `bytes` バイトになる PNG の base64（署名のあとは 0 の並び）。 */
function pngBase64OfBytes(bytes: number): string {
  return Buffer.concat([PNG_SIGNATURE, Buffer.alloc(bytes - PNG_SIGNATURE.length)]).toString(
    "base64",
  )
}

describe("parsePortraitImage", () => {
  it("svg / png / gif の data URL を形式と base64 に分ける", () => {
    expect(parsePortraitImage(`data:image/svg+xml;base64,${SVG_BASE64}`)).toEqual({
      format: "svg",
      base64: SVG_BASE64,
    })
    expect(parsePortraitImage(`data:image/png;base64,${PNG_BASE64}`)?.format).toBe("png")
    expect(parsePortraitImage(`data:image/gif;base64,${GIF_BASE64}`)?.format).toBe("gif")
    expect(
      parsePortraitImage(`data:image/gif;base64,${Buffer.from("GIF87a").toString("base64")}`)
        ?.format,
    ).toBe("gif")
  })

  it("svg は先頭の BOM・空白と、<svg より前の XML 宣言・コメントを許す", () => {
    const svg = Buffer.concat([
      UTF8_BOM,
      Buffer.from(
        '\n  <?xml version="1.0"?>\n<!-- 架空 -->\n<svg xmlns="http://www.w3.org/2000/svg"/>',
      ),
    ])

    expect(parsePortraitImage(`data:image/svg+xml;base64,${svg.toString("base64")}`)?.format).toBe(
      "svg",
    )
  })

  it("受け付けない種類（jpeg / webp / 画像でないもの）は undefined", () => {
    expect(parsePortraitImage(`data:image/jpeg;base64,${PNG_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage(`data:image/webp;base64,${PNG_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage(`data:text/html;base64,${PNG_BASE64}`)).toBeUndefined()
  })

  it("中身が宣言した形式と違うものは undefined", () => {
    expect(parsePortraitImage(`data:image/png;base64,${TEXT_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage(`data:image/gif;base64,${TEXT_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage(`data:image/svg+xml;base64,${TEXT_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage(`data:image/png;base64,${GIF_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage(`data:image/gif;base64,${PNG_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage(`data:image/svg+xml;base64,${PNG_BASE64}`)).toBeUndefined()
    expect(
      parsePortraitImage(
        `data:image/svg+xml;base64,${Buffer.from("<html></html>").toString("base64")}`,
      ),
    ).toBeUndefined()
  })

  it("data URL でない・base64 でない形は undefined", () => {
    expect(parsePortraitImage("https://example.com/portrait.png")).toBeUndefined()
    expect(parsePortraitImage(`data:image/png,${PNG_BASE64}`)).toBeUndefined()
    expect(parsePortraitImage("data:image/png;base64,あ")).toBeUndefined()
    expect(parsePortraitImage("data:image/png;base64,")).toBeUndefined()
    expect(parsePortraitImage("")).toBeUndefined()
  })

  it("base64 の長さが 4 の倍数でないものは、例外を投げず undefined", () => {
    expect(
      parsePortraitImage(`data:image/png;base64,${PNG_BASE64.replace(/=+$/u, "")}`),
    ).toBeUndefined()
    expect(parsePortraitImage(`data:image/png;base64,${PNG_BASE64}A`)).toBeUndefined()
  })

  it("デコード後の大きさが上限までなら受け取り、超えたら undefined", () => {
    const withinLimit = `data:image/png;base64,${pngBase64OfBytes(MAX_PORTRAIT_BYTES)}`
    const overLimit = `data:image/png;base64,${pngBase64OfBytes(MAX_PORTRAIT_BYTES + 1)}`

    expect(parsePortraitImage(withinLimit)).toBeDefined()
    expect(parsePortraitImage(overLimit)).toBeUndefined()
  })
})

describe("portraitFileName", () => {
  it("表情と形式から組み立てる（外から届いた名前を使わない）", () => {
    expect(portraitFileName("default", "svg")).toBe("default.svg")
    expect(portraitFileName("flustered", "gif")).toBe("flustered.gif")
  })
})
