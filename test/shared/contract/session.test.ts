import { describe, expect, it } from "vitest"

import {
  MAX_PROMPT_TEXT_LENGTH,
  SOCKET_MESSAGE_LIMIT,
} from "../../../src/shared/contract/session.ts"
import { MAX_PROMPT_ATTACHMENTS } from "../../../src/shared/session-driver/prompt-attachment.ts"
import {
  MAX_PROMPT_IMAGE_DATA_URL_LENGTH,
  MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH,
} from "../../../src/shared/session-driver/prompt-image.ts"

const MEBIBYTE = 1024 * 1024

describe("SOCKET_MESSAGE_LIMIT", () => {
  it("必要量は、件数の上限まで添えた最大の画像と、すべて逃がされた最大の文面と貼り付けた文の和", () => {
    const largestImage =
      MAX_PROMPT_IMAGE_DATA_URL_LENGTH + MAX_PROMPT_IMAGE_THUMBNAIL_DATA_URL_LENGTH
    // JSON が1字を最も長く書く形（`\uXXXX`）。
    const largestText = JSON.stringify("\u0000".repeat(MAX_PROMPT_TEXT_LENGTH)).length - 2

    expect(SOCKET_MESSAGE_LIMIT.requiredBytes).toBe(
      // 貼り付けた文は、字数の和が文面の上限まで。
      largestImage * MAX_PROMPT_ATTACHMENTS + largestText * 2,
    )
  })

  it("受信上限は必要量を切り上げた 16 MiB", () => {
    expect(SOCKET_MESSAGE_LIMIT.maxBytes).toBe(16 * MEBIBYTE)
    expect(SOCKET_MESSAGE_LIMIT.maxBytes).toBeGreaterThanOrEqual(SOCKET_MESSAGE_LIMIT.requiredBytes)
  })
})
