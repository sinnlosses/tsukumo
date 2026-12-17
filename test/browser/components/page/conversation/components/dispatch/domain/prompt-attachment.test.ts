import { describe, expect, it, vi } from "vitest"

import {
  admitPromptAttachments,
  promptAttachmentDropText,
  readPromptAttachment,
  sortPromptAttachmentFiles,
  type PromptAttachmentDrop,
  type PromptAttachmentReading,
} from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/prompt-attachment.ts"
import { thumbnailEdgeSteps } from "../../../../../../../../src/browser/components/page/conversation/domain/thumbnail-edge-step-list.ts"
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

const NO_DROP = {
  overLimit: 0,
  tooLarge: 0,
  empty: 0,
  unsupported: 0,
  broken: 0,
  duplicate: 0,
} satisfies PromptAttachmentDrop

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

  it("大きすぎる画像と 5 MiB を超えるファイルは読まずに大きすぎる数へ、0 B は空の数へ入れる", () => {
    const big = pngFile("big.png", MAX_PROMPT_IMAGE_BYTES + 1)
    const bigFile = new File([new Uint8Array(MAX_PROMPT_IMAGE_BYTES + 1)], "big.bin")
    const blank = new File([], "blank.txt")
    const memo = new File(["メモ"], "memo.md")

    const sorted = sortPromptAttachmentFiles([big, bigFile, blank, memo])

    expect(sorted.candidates).toEqual([memo])
    expect(sorted.drop).toEqual({ ...NO_DROP, tooLarge: 2, empty: 1 })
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

  it("Shift_JIS・UTF-16 のバイト列と NUL を含む文字は受け付けない種類として落とす", async () => {
    const shiftJis = new File([new Uint8Array([0x82, 0xa0, 0x82, 0xa2])], "sjis.txt")
    const utf16 = new File([new Uint8Array([0xff, 0xfe, 0x42, 0x30])], "utf16.txt")
    const nul = new File(["架空\0メモ"], "nul.txt")
    const unsupported = { kind: "unreadable", reason: "unsupported" }

    expect(await readPromptAttachment(shiftJis)).toEqual(unsupported)
    expect(await readPromptAttachment(utf16)).toEqual(unsupported)
    expect(await readPromptAttachment(nul)).toEqual(unsupported)
  })

  it("128 KiB を1バイト超えたテキストは大きすぎるとして落とす", async () => {
    const limit = 128 * 1024
    const atLimit = new File(["a".repeat(limit)], "at.txt")
    const over = new File(["a".repeat(limit + 1)], "over.txt")

    expect((await readPromptAttachment(atLimit)).kind).toBe("document")
    expect(await readPromptAttachment(over)).toEqual({ kind: "unreadable", reason: "tooLarge" })
  })

  it("中身を読み出せない File（フォルダなど）は reject せず壊れていて読めない", async () => {
    const folder = new File(["x"], "folder")
    vi.spyOn(folder, "arrayBuffer").mockRejectedValue(new DOMException("", "NotFoundError"))

    expect(await readPromptAttachment(folder)).toEqual({ kind: "unreadable", reason: "broken" })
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
      drop: { ...NO_DROP, overLimit: 1 },
    })
  })

  it("読めなかった1件が先にあっても後ろの収まる2件が入る", () => {
    const [a, b] = [textDocument("a.md"), textDocument("b.md")]

    const tray = admitPromptAttachments(
      { images: [], documents: [] },
      [{ kind: "unreadable", reason: "broken" }, document(a), document(b)],
      NO_DROP,
    )

    expect(tray).toEqual({
      images: [],
      documents: [a, b],
      drop: { ...NO_DROP, broken: 1 },
    })
  })

  it("何も落とさなければ知らせを持たず、前の知らせも引き継がない", () => {
    const held = promptImage("held")

    const tray = admitPromptAttachments(
      { images: [], documents: [], drop: { ...NO_DROP, overLimit: 1, broken: 1 } },
      [image(held)],
      NO_DROP,
    )

    expect(tray).toEqual({ images: [held], documents: [] })
  })

  it("同じ画像と、同じ名前・本文のテキストは2つ目から添えずに重複として数える", () => {
    const first = promptImage("same")
    const memo = textDocument("memo.md")

    const tray = admitPromptAttachments(
      { images: [], documents: [] },
      [image(first), image({ ...first, thumbnail: "data:image/webp;base64,other" })],
      NO_DROP,
    )
    const memos = admitPromptAttachments(
      { images: [], documents: [] },
      [document(memo), document({ ...memo })],
      NO_DROP,
    )

    expect(tray).toEqual({ images: [first], documents: [], drop: { ...NO_DROP, duplicate: 1 } })
    expect(memos).toEqual({ images: [], documents: [memo], drop: { ...NO_DROP, duplicate: 1 } })
  })

  it("札にある添付と同じものも重複で、札が埋まっていても件数の上限より先に数える", () => {
    const [a, b] = [textDocument("a.md"), textDocument("b.md")]

    const tray = admitPromptAttachments({ images: [], documents: [a, b] }, [document(a)], NO_DROP)

    expect(tray).toEqual({ images: [], documents: [a, b], drop: { ...NO_DROP, duplicate: 1 } })
  })

  it("名前だけが違う PDF は別の添付になる", () => {
    const pdf = (name: string): PromptDocument => ({
      format: "pdf",
      name,
      data: "data:application/pdf;base64,JVBERi0xLjQ=",
    })

    const tray = admitPromptAttachments(
      { images: [], documents: [] },
      [document(pdf("a.pdf")), document(pdf("b.pdf"))],
      NO_DROP,
    )

    expect(tray).toEqual({ images: [], documents: [pdf("a.pdf"), pdf("b.pdf")] })
  })
})

describe("promptAttachmentDropText", () => {
  it.each([
    ["overLimit", `添付は${String(MAX_PROMPT_ATTACHMENTS)}件まで`],
    ["tooLarge", "大きすぎる"],
    ["empty", "中身が空"],
    ["unsupported", "画像・PDF・UTF-8 のテキストのどれでもない"],
    ["broken", "壊れていて読めない"],
    ["duplicate", "同じファイルを添えている"],
  ] as const)("理由が %s だけなら単独の文で言う", (key, reason) => {
    expect(promptAttachmentDropText({ ...NO_DROP, [key]: 1 })).toBe(
      `1件は添えていません（${reason}）`,
    )
  })

  it("同じ理由が複数件でも合わせた件数で単独の文にする", () => {
    expect(promptAttachmentDropText({ ...NO_DROP, unsupported: 3 })).toBe(
      "3件は添えていません（画像・PDF・UTF-8 のテキストのどれでもない）",
    )
  })

  it("理由が2つ以上のときは表の順に語と件数を並べ、0 の理由は出さない", () => {
    expect(promptAttachmentDropText({ ...NO_DROP, empty: 2, tooLarge: 1 })).toBe(
      "3件は添えていません（大きすぎる 1件・中身が空 2件）",
    )
    expect(
      promptAttachmentDropText({
        overLimit: 1,
        tooLarge: 1,
        empty: 1,
        unsupported: 1,
        broken: 1,
        duplicate: 1,
      }),
    ).toBe(
      `6件は添えていません（${String(MAX_PROMPT_ATTACHMENTS)}件を超えた 1件・大きすぎる 1件・中身が空 1件・受け付けない種類 1件・壊れていて読めない 1件・同じファイル 1件）`,
    )
  })
})

describe("thumbnailEdgeSteps", () => {
  it("1280 超は 1280 から、以下はその長辺から始め、元より小さい段だけを続ける", () => {
    expect(thumbnailEdgeSteps(1600)).toEqual([1280, 1024, 800, 640, 512, 400, 320, 256])
    expect(thumbnailEdgeSteps(800)).toEqual([800, 640, 512, 400, 320, 256])
    expect(thumbnailEdgeSteps(200)).toEqual([200])
  })
})
