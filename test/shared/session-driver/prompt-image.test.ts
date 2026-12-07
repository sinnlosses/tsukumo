import { describe, expect, it } from "vitest"

import {
  isPromptImageMediaType,
  MAX_PROMPT_IMAGE_DATA_URL_LENGTH,
  MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH,
  parsePromptImage,
  parsePromptImageThumbnail,
} from "../../../src/shared/session-driver/prompt-image.ts"

/** 原寸1枚の上限（5 MiB）。 */
const MAX_PROMPT_IMAGE_BYTES = 5 * 1024 * 1024

// 中身は見ないので、base64 として読める短い文字列で足りる。
const IMAGE_BASE64 = "iVBORw0KGgo="

/** 文字列の長さがちょうど `length` になる data URL（中身は読めるが、絵ではない）。 */
function dataUrlOfLength(length: number): string {
  const prefix = "data:image/png;base64,"
  const payloadLength = Math.floor((length - prefix.length) / 4) * 4
  return `${prefix}${"A".repeat(payloadLength)}`
}

describe("parsePromptImage", () => {
  it("受け付けるのは png / jpeg / gif / webp の4つ", () => {
    expect(parsePromptImage(`data:image/png;base64,${IMAGE_BASE64}`)).toEqual({
      mediaType: "image/png",
      base64: IMAGE_BASE64,
    })
    expect(parsePromptImage(`data:image/jpeg;base64,${IMAGE_BASE64}`)?.mediaType).toBe("image/jpeg")
    expect(parsePromptImage(`data:image/gif;base64,${IMAGE_BASE64}`)?.mediaType).toBe("image/gif")
    expect(parsePromptImage(`data:image/webp;base64,${IMAGE_BASE64}`)?.mediaType).toBe("image/webp")
  })

  it("形式外は undefined（`.svg` は API が取らないので、立ち絵と違って渡せない）", () => {
    expect(parsePromptImage(`data:image/svg+xml;base64,${IMAGE_BASE64}`)).toBeUndefined()
    expect(parsePromptImage(`data:image/bmp;base64,${IMAGE_BASE64}`)).toBeUndefined()
    expect(parsePromptImage(`data:text/plain;base64,${IMAGE_BASE64}`)).toBeUndefined()
    expect(parsePromptImage(`data:application/pdf;base64,${IMAGE_BASE64}`)).toBeUndefined()
  })

  it("data URL として読めない形は undefined", () => {
    expect(parsePromptImage("")).toBeUndefined()
    expect(parsePromptImage("架空の文字列")).toBeUndefined()
    expect(parsePromptImage("https://example.invalid/a.png")).toBeUndefined()
    // `;base64` の無い形（画面が作るのは `readAsDataURL` の形だけ）。
    expect(parsePromptImage("data:image/png,AAAA")).toBeUndefined()
  })

  it("上限を超える大きさは undefined", () => {
    expect(parsePromptImage(dataUrlOfLength(MAX_PROMPT_IMAGE_DATA_URL_LENGTH))).toBeUndefined()
    expect(parsePromptImage(dataUrlOfLength(MAX_PROMPT_IMAGE_DATA_URL_LENGTH * 2))).toBeUndefined()
  })

  it("上限ちょうどの大きさは受け取る（境目で落とさない）", () => {
    // base64 の4文字＝3バイトなので、上限そのものになる長さから組む。
    const atLimit = `data:image/png;base64,${"A".repeat((MAX_PROMPT_IMAGE_BYTES / 3) * 4)}`

    expect(parsePromptImage(atLimit)?.mediaType).toBe("image/png")
  })
})

describe("parsePromptImageThumbnail", () => {
  it("コピーの上限は原寸よりずっと厳しい（記録に残り続けるのはコピーだけ）", () => {
    expect(MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH).toBeLessThan(
      MAX_PROMPT_IMAGE_DATA_URL_LENGTH,
    )

    // 原寸としては通るが、コピーとしては大きすぎる長さ。
    const betweenLimits = dataUrlOfLength(MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH * 2)

    expect(parsePromptImage(betweenLimits)?.mediaType).toBe("image/png")
    expect(parsePromptImageThumbnail(betweenLimits)).toBeUndefined()
  })
})

describe("isPromptImageMediaType", () => {
  it.each([
    ["image/png", true],
    ["image/jpeg", true],
    ["image/gif", true],
    ["image/webp", true],
    ["image/svg+xml", false],
    ["", false],
  ])("%s は %s（`File.type` の検査に使う）", (mediaType, expected) => {
    expect(isPromptImageMediaType(mediaType)).toBe(expected)
  })
})
