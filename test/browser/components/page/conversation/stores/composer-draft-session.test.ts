import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { saveSessionDraft } from "../../../../../../src/browser/components/page/conversation/domain/composer-draft-storage.ts"
import {
  EMPTY_DRAFT,
  useComposerDraft,
} from "../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import "../../../../../../src/browser/components/page/conversation/stores/composer-draft-session.ts"
import type { SessionRecord } from "../../../../../../src/shared/session/session-record.ts"
import { checkedSessionId } from "../../../../../fixture/session-id.ts"
import { asideRecord, requestRecord, speechRecord } from "../../../../../fixture/session-record.ts"
import { advanceState, putSession, stateWith } from "../../../../session-store.ts"

const SESSION_ID = checkedSessionId("a")
const SAVED_TEXT = "架空の打ちかけ\n"
const SENT_TEXT = SAVED_TEXT.trim()
const BASE = [requestRecord({ turnId: 0 }), speechRecord()]

function shownWith(...records: SessionRecord[]) {
  return stateWith({ session: { kind: "identified", sessionId: SESSION_ID }, records })
}

function draftText(): string {
  return useComposerDraft.getState().draft.text
}

describe("ほかのタブで送られた依頼と下書き", () => {
  beforeEach(() => {
    saveSessionDraft(SESSION_ID, { text: SAVED_TEXT, caret: SAVED_TEXT.length })
  })

  afterEach(() => {
    putSession(stateWith({ session: { kind: "starting" } }))
    localStorage.clear()
  })

  it.each([
    ["依頼", requestRecord({ turnId: 1, text: SENT_TEXT })],
    ["補足メッセージ", asideRecord({ text: SENT_TEXT })],
  ])("保存分から戻った下書きと同じ文の%sが届くと、入力欄が空になる", (_, sent) => {
    putSession(shownWith(...BASE))
    expect(draftText()).toBe(SAVED_TEXT)

    advanceState(shownWith(...BASE, sent))
    expect(useComposerDraft.getState().draft).toEqual(EMPTY_DRAFT)
  })

  it("1行目を字下げした下書きは、同じ字下げの依頼が届くと空になる", () => {
    putSession(shownWith(...BASE))
    const indented = "\n    架空のコード\n        return 1\n"
    useComposerDraft.getState().typeDraft({ text: indented, caret: indented.length })

    advanceState(
      shownWith(...BASE, requestRecord({ turnId: 1, text: "    架空のコード\n        return 1" })),
    )
    expect(useComposerDraft.getState().draft).toEqual(EMPTY_DRAFT)
  })

  it("書き足した下書きは、元の文の依頼が届いても残る", () => {
    putSession(shownWith(...BASE))
    const added = `${SAVED_TEXT}書き足し`
    useComposerDraft.getState().typeDraft({ text: added, caret: added.length })

    advanceState(shownWith(...BASE, requestRecord({ turnId: 1, text: SENT_TEXT })))
    expect(draftText()).toBe(added)
  })

  it("開き直したときの履歴に同じ文の依頼があっても、戻した下書きは残る", () => {
    putSession(shownWith(...BASE, requestRecord({ turnId: 1, text: SENT_TEXT })))
    expect(draftText()).toBe(SAVED_TEXT)
  })
})
