import { describe, expect, it } from "vitest"

import {
  attachmentBlocks,
  createPromptStream,
} from "../../../../../src/server/session-driver/adapter/sdk/sdk-prompt-stream.ts"
import { createPromptDelayWatch } from "../../../../../src/server/session-driver/core/prompt-delay.ts"

function newPromptStream() {
  return createPromptStream(
    createPromptDelayWatch(() => undefined),
    () => 0,
  )
}

const UUID = "00000000-0000-4000-8000-000000000001"

// PNG の署名の8バイトだけの架空の画像と、`%PDF-1.7` の8バイトだけの架空の PDF（実物のファイルは使わない）。
const TINY_PNG_DATA_URL = "data:image/png;base64,iVBORw0KGgo="
const PDF_BASE64 = "JVBERi0xLjc="

describe("createPromptStream", () => {
  it("文面だけの依頼は、利用者の入力の印と文字列の content と、渡した uuid を持つメッセージで流れる", async () => {
    const prompts = newPromptStream()
    prompts.push({ text: "作り物の依頼", attachments: [], uuid: UUID })

    const first = await prompts.stream()[Symbol.asyncIterator]().next()

    expect(first.value).toMatchObject({
      type: "user",
      origin: { kind: "human" },
      message: { role: "user", content: "作り物の依頼" },
      uuid: UUID,
    })
  })

  it("画像と文書を添えた依頼も利用者の入力の印を持ち、content は画像・文書の document ブロック・文面の順になる", async () => {
    const prompts = newPromptStream()
    const attachments = attachmentBlocks({
      images: [{ full: TINY_PNG_DATA_URL, thumbnail: TINY_PNG_DATA_URL }],
      documents: [
        {
          format: "pdf",
          name: "架空の資料.pdf",
          data: `data:application/pdf;base64,${PDF_BASE64}`,
        },
        { format: "text", name: "架空のメモ.md", text: "架空のメモ" },
      ],
    })
    prompts.push({ text: "作り物の依頼", attachments, uuid: UUID })

    const first = await prompts.stream()[Symbol.asyncIterator]().next()

    expect(first.value).toMatchObject({ origin: { kind: "human" } })
    // 一致で比べるので、引用（citations）のような余計な欄が付いても落ちる。
    expect(first.done === true ? undefined : first.value.message.content).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw0KGgo=" } },
      {
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: PDF_BASE64 },
        title: "架空の資料.pdf",
      },
      {
        type: "document",
        source: { type: "text", media_type: "text/plain", data: "架空のメモ" },
        title: "架空のメモ.md",
      },
      { type: "text", text: "作り物の依頼" },
    ])
  })

  it("end のあとは、溜まった依頼を流し終えて stream が終わる", async () => {
    const prompts = newPromptStream()
    prompts.push({ text: "作り物の依頼", attachments: [], uuid: UUID })
    prompts.end()
    const iterator = prompts.stream()[Symbol.asyncIterator]()

    const first = await iterator.next()
    const second = await iterator.next()

    expect(first.done).toBe(false)
    expect(second.done).toBe(true)
  })
})
