import { act } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { saveInquiryDraft } from "../../../../../../src/browser/components/page/conversation/domain/inquiry-draft-storage.ts"
import { useInquiryDraft } from "../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import "../../../../../../src/browser/components/page/conversation/stores/inquiry-draft-session.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import { question, questionPending } from "../../../../../fixture/inquiry-pending.ts"
import { putSession, putState } from "../../../../session-store.ts"

const STORAGE_KEY = "tsukumo-inquiry-draft:v1"
const PENDING = questionPending([question({ multiSelect: true })])
const labelsOf = (): readonly string[] => ["A案", "B案"]

function pendingState() {
  return { ...INITIAL_SESSION_STATE, pending: [PENDING] }
}

afterEach(() => {
  putSession(INITIAL_SESSION_STATE)
  useInquiryDraft.setState({ draft: undefined })
  localStorage.clear()
})

describe("お伺いの組み立て中の答えと再読み込み", () => {
  it("答え待ちが届いた時点で、保存分が組み立て中の答えに入る", () => {
    saveInquiryDraft(
      PENDING.id,
      { index: 0, selections: [["B案"]], writtenAnswers: [], entrusted: [] },
      labelsOf,
    )

    putSession(pendingState())

    expect(useInquiryDraft.getState().draft?.answer.selections).toEqual([["B案"]])
  })

  it("選ぶと保存され、答え終わると保存が消える", () => {
    putSession(pendingState())

    act(() => {
      useInquiryDraft.setState({
        draft: {
          pendingId: PENDING.id,
          answer: { index: 0, selections: [["A案"]], writtenAnswers: [], entrusted: [] },
        },
      })
    })
    expect(localStorage.getItem(STORAGE_KEY)).toContain(PENDING.id)

    act(() => putState(INITIAL_SESSION_STATE))

    expect(localStorage.getItem(STORAGE_KEY)).not.toContain(PENDING.id)
  })

  it("別の答え待ちの保存分は入らない", () => {
    saveInquiryDraft(
      "ask-other",
      { index: 0, selections: [["B案"]], writtenAnswers: [], entrusted: [] },
      labelsOf,
    )

    putSession(pendingState())

    expect(useInquiryDraft.getState().draft).toBeUndefined()
  })
})
