import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { PresentationalConversation } from "../../../../../src/browser/components/page/conversation/presentational-conversation.tsx"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { detailRecord, requestRecord } from "../../../../fixture/session-record.ts"
import { typedElement } from "../../../../typed-element.ts"
import { createTestQueryClient } from "../../../query-client.tsx"
import { putSession } from "../../../session-store.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

function renderConversation(chatMode: boolean): void {
  putSession({
    ...INITIAL_SESSION_STATE,
    chatMode,
    records: [requestRecord({ text: "架空の依頼", turnId: 0 }), detailRecord("本文")],
  })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <PresentationalConversation chatMode={chatMode} pendingAskCardShown={false} />
    </QueryClientProvider>,
  )
}

describe("PresentationalConversation（見出しの段）", () => {
  it.each([
    ["仕事", false],
    ["雑談", true],
  ])("%sのとき、h1 がちょうど1つあり、どの h2 よりも前に来る", (_, chatMode) => {
    renderConversation(chatMode)

    const h1 = screen.getByRole("heading", { level: 1 })
    const firstH2 = typedElement(document.querySelector("h2"), HTMLHeadingElement, "h2")
    expect(h1.compareDocumentPosition(firstH2)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })
})
