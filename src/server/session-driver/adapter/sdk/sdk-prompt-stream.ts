// SDK へ渡す依頼のストリーミング入力。依頼が届くたびに user メッセージを1つ流す。
// 流す依頼には利用者の入力の印（`origin: { kind: "human" }`）を付ける。復元はこの欄で依頼を見分ける。

import type { UUID } from "node:crypto"

import type { SDKUserMessage } from "@anthropic-ai/claude-agent-sdk"

import {
  type PromptDocument,
  promptPdfBase64,
} from "../../../../shared/session-driver/prompt-document.ts"
import {
  parsePromptImage,
  type PromptImage,
} from "../../../../shared/session-driver/prompt-image.ts"
import type { PromptDelayWatch } from "../../core/prompt-delay.ts"

/**
 * 送る依頼1件。
 * 駆動が持つ原寸の画像と文書の中身はここまでで、`stream()` が渡したあとは持たない（拡大表示のために残すのは棚の側）。
 */
export type Prompt = {
  readonly text: string
  /** 添付（画像と文書）の内容ブロック。並びは {@link attachmentBlocks} が決める。 */
  readonly attachments: readonly PromptContentBlock[]
  /** 流す user メッセージの `uuid`。transcript の行の `uuid` にそのまま入り、入力の記録の鍵になる。 */
  readonly uuid: UUID
}

/** user メッセージの内容ブロック1つ。`MessageParam` の型をそのまま使う（自前の型を作らない）。 */
export type PromptContentBlock = Extract<
  SDKUserMessage["message"]["content"],
  readonly unknown[]
>[number]

/**
 * ストリーミング入力。
 * `query` には「まだ終わらない」非同期イテレータを渡し、依頼が届くたびに user メッセージを1つ流す。
 *
 * 添付（画像と文書）を添えられるのはストリーミング入力だけ（単発入力は受け付けない）。
 * 添えたときは `content` を配列にし、添付のブロックを先に、文面を後ろに置く。
 */
export function createPromptStream(
  delayWatch: PromptDelayWatch,
  now: () => number,
): {
  readonly push: (prompt: Prompt) => void
  readonly end: () => void
  readonly stream: () => AsyncIterable<SDKUserMessage>
} {
  const waiting: Prompt[] = []
  let wake: (() => void) | undefined = undefined
  let closed = false

  const notify = (): void => {
    const resume = wake
    wake = undefined
    resume?.()
  }

  return {
    push: (prompt) => {
      waiting.push(prompt)
      notify()
    },
    end: () => {
      closed = true
      notify()
    },
    stream: async function* () {
      while (true) {
        const prompt = waiting.shift()
        if (prompt === undefined) {
          if (closed) {
            return
          }
          await new Promise<void>((resolve) => {
            wake = resolve
          })
          continue
        }

        yield {
          type: "user",
          message: { role: "user", content: promptContent(prompt) },
          parent_tool_use_id: null,
          session_id: "",
          origin: { kind: "human" },
          uuid: prompt.uuid,
        }
        delayWatch.written(now())
      }
    },
  }
}

/** 依頼に添えた画像と文書を、モデルへ渡す内容ブロックの並び（画像が先、文書が後ろ）にする。 */
export function attachmentBlocks(prompt: {
  readonly images: readonly PromptImage[]
  readonly documents: readonly PromptDocument[]
}): readonly PromptContentBlock[] {
  return [...prompt.images.flatMap(toImageBlocks), ...prompt.documents.map(toDocumentBlock)]
}

/**
 * 依頼に添えられた画像1枚を、モデルへ渡す内容ブロックにする。
 * 渡せない形・大きすぎるものは空（その1枚を諦めて依頼そのものは送る）。
 * 形は境界（契約の zod）で見てあるので、ここは同じ関数でほどくだけ。
 */
function toImageBlocks(image: PromptImage): readonly PromptContentBlock[] {
  const source = parsePromptImage(image.full)
  return source === undefined
    ? []
    : [
        {
          type: "image",
          source: { type: "base64", media_type: source.mediaType, data: source.base64 },
        },
      ]
}

/**
 * 文書1件の `document` ブロック。名前は `title` に入れ、引用（`citations`）は付けない。
 * PDF は base64 のまま、テキストは文字列のまま渡す（API の `Base64PDFSource`・`PlainTextSource`）。
 */
function toDocumentBlock(document: PromptDocument): PromptContentBlock {
  return document.format === "pdf"
    ? {
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: promptPdfBase64(document.data),
        },
        title: document.name,
      }
    : {
        type: "document",
        source: { type: "text", media_type: "text/plain", data: document.text },
        title: document.name,
      }
}

/** 依頼1件の `content`。添付が無ければ文字列のまま。 */
function promptContent(prompt: Prompt): SDKUserMessage["message"]["content"] {
  return prompt.attachments.length === 0
    ? prompt.text
    : [...prompt.attachments, { type: "text", text: prompt.text }]
}
