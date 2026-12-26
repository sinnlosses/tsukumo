import { act } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useComposerDraft } from "../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useDraftLineRequest } from "../../../../../src/browser/stores/draft-line-request.ts"
import { renderComposer, resetComposerTest, textArea } from "../../../composer-harness.tsx"
import type { SentCommand } from "../../../session-store.ts"

/** ほかの画面から頼まれた1行が、入力欄の下書きになることを測る。 */

afterEach(() => {
  useDraftLineRequest.getState().clear()
  resetComposerTest()
})

describe("Composer（頼まれた1行）", () => {
  it("打ちかけの前に入れて、送らない", () => {
    const sent: SentCommand[] = []
    useComposerDraft.setState({ draft: { text: "架空の打ちかけ", caret: 0 } })

    renderComposer({}, (command) => {
      sent.push(command)
    })
    act(() => {
      useDraftLineRequest.getState().request("架空の依頼: ")
    })

    expect(textArea().value).toBe("架空の依頼: \n架空の打ちかけ")
    expect(document.activeElement).toBe(textArea())
    expect(useDraftLineRequest.getState().line).toBeUndefined()
    expect(sent).toEqual([])
  })
})
