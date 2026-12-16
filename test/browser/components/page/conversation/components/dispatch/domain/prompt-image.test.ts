import { describe, expect, it } from "vitest"

import {
  admitPromptImages,
  promptImageDropText,
  sortPromptImageFiles,
  type PromptImageDrop,
  type PromptImageReading,
} from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/prompt-image.ts"
import { MAX_PROMPT_ATTACHMENTS } from "../../../../../../../../src/shared/session-driver/prompt-attachment.ts"
import {
  MAX_PROMPT_IMAGE_BYTES,
  type PromptImage,
} from "../../../../../../../../src/shared/session-driver/prompt-image.ts"

function pngFile(name: string, bytes = 8): File {
  return new File([new Uint8Array(bytes)], name, { type: "image/png" })
}

function promptImage(name: string): PromptImage {
  return { full: `data:image/png;base64,${name}`, thumbnail: `data:image/webp;base64,${name}` }
}

function read(image: PromptImage): PromptImageReading {
  return { kind: "read", image }
}

const NO_DROP = { overLimit: 0, unreadable: 0 } satisfies PromptImageDrop

describe("sortPromptImageFiles", () => {
  it("上限を超えた分は読まずに上限で落とした数に入れる", () => {
    const files = Array.from({ length: MAX_PROMPT_ATTACHMENTS + 1 }, (_, at) =>
      pngFile(`${at}.png`),
    )

    const sorted = sortPromptImageFiles(files)

    expect(sorted.candidates).toEqual(files.slice(0, MAX_PROMPT_ATTACHMENTS))
    expect(sorted.drop).toEqual({ overLimit: 1, unreadable: 0 })
    expect(promptImageDropText(sorted.drop)).toBe(
      `1件は添えていません（画像は${String(MAX_PROMPT_ATTACHMENTS)}枚まで）`,
    )
  })

  it("受け付けない種類と 5 MiB を超える画像は、読む枠を使わず読めない数に入れる", () => {
    const text = new File(["メモ"], "memo.txt", { type: "text/plain" })
    const big = pngFile("big.png", MAX_PROMPT_IMAGE_BYTES + 1)
    const small = pngFile("small.png")

    const sorted = sortPromptImageFiles([text, big, small])

    expect(sorted.candidates).toEqual([small])
    expect(sorted.drop).toEqual({ overLimit: 0, unreadable: 2 })
    expect(promptImageDropText(sorted.drop)).toBe("2件は添えていません（読めない種類か 5 MiB 超）")
  })

  it("5 MiB ちょうどの画像は読む候補に残す", () => {
    const atLimit = pngFile("at-limit.png", MAX_PROMPT_IMAGE_BYTES)

    expect(sortPromptImageFiles([atLimit])).toEqual({
      candidates: [atLimit],
      drop: { overLimit: 0, unreadable: 0 },
    })
  })
})

describe("admitPromptImages", () => {
  it("札の空きを超えた分は上限で落とした数に足す", () => {
    const held = promptImage("held")
    const [first, second] = [promptImage("first"), promptImage("second")]

    const tray = admitPromptImages({ images: [held] }, [read(first), read(second)], NO_DROP)

    expect(tray).toEqual({ images: [held, first], drop: { overLimit: 1, unreadable: 0 } })
  })

  it("読めなかった1件は読めない数に足す", () => {
    const image = promptImage("read")

    const tray = admitPromptImages({ images: [] }, [{ kind: "unreadable" }, read(image)], NO_DROP)

    expect(tray).toEqual({ images: [image], drop: { overLimit: 0, unreadable: 1 } })
  })

  it("何も落とさなければ知らせを持たず、前の知らせも引き継がない", () => {
    const image = promptImage("read")

    const tray = admitPromptImages(
      { images: [], drop: { overLimit: 1, unreadable: 1 } },
      [read(image)],
      NO_DROP,
    )

    expect(tray).toEqual({ images: [image] })
  })
})

describe("promptImageDropText", () => {
  it("理由が2つあるときは合わせた件数と理由ごとの件数を1行に並べる", () => {
    expect(promptImageDropText({ overLimit: 1, unreadable: 1 })).toBe(
      `2件は添えていません（${String(MAX_PROMPT_ATTACHMENTS)}枚を超えた1件・読めない1件）`,
    )
  })
})
