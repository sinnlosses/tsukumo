import { describe, expect, it, vi } from "vitest"

import {
  admitPromptAttachments,
  promptAttachmentDropText,
  readPromptAttachment,
  sortPromptAttachmentFiles,
  type PromptAttachmentDrop,
  type PromptAttachmentReading,
} from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/prompt-attachment.ts"
import { MAX_PROMPT_ATTACHMENTS } from "../../../../../../../../src/shared/session-driver/prompt-attachment.ts"
import type { PromptDocument } from "../../../../../../../../src/shared/session-driver/prompt-document.ts"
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

function textDocument(name: string): PromptDocument {
  return { format: "text", name, text: "架空のメモ" }
}

function image(value: PromptImage): PromptAttachmentReading {
  return { kind: "image", image: value }
}

function document(value: PromptDocument): PromptAttachmentReading {
  return { kind: "document", document: value }
}

const NO_DROP = { overLimit: 0, unreadable: 0 } satisfies PromptAttachmentDrop

describe("sortPromptAttachmentFiles", () => {
  it("件数では切らず、読む候補を全部残す", () => {
    const files = Array.from({ length: MAX_PROMPT_ATTACHMENTS + 1 }, (_, at) =>
      pngFile(`${at}.png`),
    )

    expect(sortPromptAttachmentFiles(files)).toEqual({
      candidates: files,
      drop: NO_DROP,
    })
  })

  it("大きすぎる画像と 5 MiB を超えるファイルは読まずに読めない数へ入れる", () => {
    const big = pngFile("big.png", MAX_PROMPT_IMAGE_BYTES + 1)
    const bigFile = new File([new Uint8Array(MAX_PROMPT_IMAGE_BYTES + 1)], "big.bin")
    const memo = new File(["メモ"], "memo.md")

    const sorted = sortPromptAttachmentFiles([big, bigFile, memo])

    expect(sorted.candidates).toEqual([memo])
    expect(sorted.drop).toEqual({ overLimit: 0, unreadable: 2 })
  })
})

describe("readPromptAttachment", () => {
  it("File.type が空のテキストは文書になる", async () => {
    const file = new File(["架空のメモ"], "memo.md")

    expect(await readPromptAttachment(file)).toEqual({
      kind: "document",
      document: { format: "text", name: "memo.md", text: "架空のメモ" },
    })
  })

  it("File.type が text/plain でも先頭が %PDF- なら PDF になる", async () => {
    const file = new File(["%PDF-1.7 架空"], "spec.txt", { type: "text/plain" })

    const reading = await readPromptAttachment(file)

    expect(reading.kind).toBe("document")
    expect(reading.kind === "document" && reading.document).toMatchObject({
      format: "pdf",
      data: expect.stringMatching(/^data:application\/pdf;base64,JVBERi0/u),
    })
  })

  it("UTF-8 として読めないバイト列と NUL を含む文字は読めない", async () => {
    const broken = new File([new Uint8Array([0xff, 0xfe, 0x00])], "broken.bin")
    const nul = new File(["架空\0メモ"], "nul.txt")

    expect(await readPromptAttachment(broken)).toEqual({ kind: "unreadable" })
    expect(await readPromptAttachment(nul)).toEqual({ kind: "unreadable" })
  })

  it("128 KiB を1バイト超えたテキストは読めない", async () => {
    const limit = 128 * 1024
    const atLimit = new File(["a".repeat(limit)], "at.txt")
    const over = new File(["a".repeat(limit + 1)], "over.txt")

    expect((await readPromptAttachment(atLimit)).kind).toBe("document")
    expect(await readPromptAttachment(over)).toEqual({ kind: "unreadable" })
  })

  it("中身を読み出せない File（フォルダなど）は reject せず読めない", async () => {
    const folder = new File([], "folder")
    vi.spyOn(folder, "arrayBuffer").mockRejectedValue(new DOMException("", "NotFoundError"))

    expect(await readPromptAttachment(folder)).toEqual({ kind: "unreadable" })
  })
})

describe("admitPromptAttachments", () => {
  it("画像1と文書2を届けると3件目は上限で落とした数に入る", () => {
    const first = promptImage("first")
    const [a, b] = [textDocument("a.md"), textDocument("b.md")]

    const tray = admitPromptAttachments(
      { images: [], documents: [] },
      [image(first), document(a), document(b)],
      NO_DROP,
    )

    expect(tray).toEqual({
      images: [first],
      documents: [a],
      drop: { overLimit: 1, unreadable: 0 },
    })
  })

  it("読めなかった1件が先にあっても後ろの収まる2件が入る", () => {
    const [a, b] = [textDocument("a.md"), textDocument("b.md")]

    const tray = admitPromptAttachments(
      { images: [], documents: [] },
      [{ kind: "unreadable" }, document(a), document(b)],
      NO_DROP,
    )

    expect(tray).toEqual({
      images: [],
      documents: [a, b],
      drop: { overLimit: 0, unreadable: 1 },
    })
  })

  it("何も落とさなければ知らせを持たず、前の知らせも引き継がない", () => {
    const held = promptImage("held")

    const tray = admitPromptAttachments(
      { images: [], documents: [], drop: { overLimit: 1, unreadable: 1 } },
      [image(held)],
      NO_DROP,
    )

    expect(tray).toEqual({ images: [held], documents: [] })
  })
})

describe("promptAttachmentDropText", () => {
  it("上限だけのときは添付の件数の上限を言う", () => {
    expect(promptAttachmentDropText({ overLimit: 1, unreadable: 0 })).toBe(
      `1件は添えていません（添付は${String(MAX_PROMPT_ATTACHMENTS)}件まで）`,
    )
  })

  it("理由が2つあるときは合わせた件数と理由ごとの件数を1行に並べる", () => {
    expect(promptAttachmentDropText({ overLimit: 1, unreadable: 1 })).toBe(
      `2件は添えていません（${String(MAX_PROMPT_ATTACHMENTS)}件を超えた1件・読めない1件）`,
    )
  })
})
