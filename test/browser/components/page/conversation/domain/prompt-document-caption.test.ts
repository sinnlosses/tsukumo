import { describe, expect, it } from "vitest"

import { promptDocumentCaption } from "../../../../../../src/browser/components/page/conversation/domain/prompt-document-caption.ts"

describe("promptDocumentCaption", () => {
  it.each([
    [{ format: "text", name: "a.md", bytes: 1023 }, "テキスト・1023 B"],
    [{ format: "text", name: "a.md", bytes: 1024 }, "テキスト・1 KB"],
    [{ format: "text", name: "a.md", bytes: 3 * 1024 }, "テキスト・3 KB"],
    [{ format: "pdf", name: "a.pdf", bytes: 1_258_291 }, "PDF・1.2 MB"],
    [{ format: "pdf", name: "a.pdf", bytes: 1_048_064 }, "PDF・1.0 MB"],
    [{ format: "pdf", name: "a.pdf", bytes: 1_048_575 }, "PDF・1.0 MB"],
  ] as const)("%o は %s", (document, expected) => {
    expect(promptDocumentCaption(document)).toBe(expected)
  })
})
