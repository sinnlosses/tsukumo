import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { saveSessionDraft } from "../../../../../../src/browser/components/page/conversation/domain/composer-draft-storage.ts"
import {
  EMPTY_DRAFT,
  useComposerDraft,
} from "../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import "../../../../../../src/browser/components/page/conversation/stores/composer-draft-session.ts"
import { useSessionOverview } from "../../../../../../src/browser/stores/session-overview.ts"
import type { SessionRecord } from "../../../../../../src/shared/session/session-record.ts"
import type { SessionState } from "../../../../../../src/shared/session/session-state.ts"
import { checkedSessionId } from "../../../../../fixture/session-id.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import { asideRecord, requestRecord, speechRecord } from "../../../../../fixture/session-record.ts"
import { checkedSessionSlot } from "../../../../../fixture/session-slot.ts"
import { advanceState, putSession, putState, stateWith } from "../../../../session-store.ts"

const SESSION_ID = checkedSessionId("a")
const SAVED_TEXT = "架空の打ちかけ\n"
const SENT_TEXT = SAVED_TEXT.trim()
const BASE = [requestRecord({ turnId: 0 }), speechRecord()]

function shownWith(...records: SessionRecord[]) {
  return stateWith({ session: { kind: "identified", sessionId: SESSION_ID }, records })
}

function putOverviews(...slots: readonly number[]): void {
  useSessionOverview.getState().putOverviews(slots.map((slot) => fakeSessionOverview(slot)))
}

function draftText(): string {
  return useComposerDraft.getState().draft.text
}

describe("描いている件が替わったときの下書き", () => {
  const typeText = (text: string): void => {
    useComposerDraft.getState().typeDraft({ text, caret: text.length })
  }
  /** 接続と同じ順で、描く番号を替えてからその件の姿を届ける。 */
  const draw = (slot: number, session: SessionState["session"]): void => {
    useSessionOverview.getState().showSlot(checkedSessionSlot(slot))
    putState(stateWith({ session }))
  }
  const identified = (id: string): SessionState["session"] => ({
    kind: "identified",
    sessionId: checkedSessionId(id),
  })

  beforeEach(() => {
    putOverviews(1, 2)
  })

  afterEach(() => {
    localStorage.clear()
  })

  it("ID の決まっていない件どうしでも混ざらず、戻ると打ちかけが戻る", () => {
    draw(1, { kind: "starting" })
    typeText("1件目の架空の打ちかけ")

    draw(2, { kind: "starting" })
    expect(draftText()).toBe("")
    typeText("2件目の架空の打ちかけ")

    draw(1, { kind: "starting" })
    expect(draftText()).toBe("1件目の架空の打ちかけ")
    draw(2, { kind: "starting" })
    expect(draftText()).toBe("2件目の架空の打ちかけ")
  })

  it("ID の決まっていない件の打ちかけは、ID のある件へ移らない", () => {
    draw(1, { kind: "starting" })
    typeText("1件目の架空の打ちかけ")

    draw(2, identified("b"))
    expect(draftText()).toBe("")
    typeText("2件目の架空の打ちかけ")

    draw(1, { kind: "starting" })
    expect(draftText()).toBe("1件目の架空の打ちかけ")
    draw(2, identified("b"))
    expect(draftText()).toBe("2件目の架空の打ちかけ")
  })

  it("離れているあいだに ID が決まっても、その件の打ちかけが戻る", () => {
    draw(1, { kind: "starting" })
    typeText("1件目の架空の打ちかけ")
    draw(2, identified("b"))

    draw(1, identified("a"))

    expect(draftText()).toBe("1件目の架空の打ちかけ")
  })

  it("閉じた件の打ちかけは、同じ番号を使い回した件に出さない", () => {
    draw(1, { kind: "starting" })
    typeText("閉じる件の架空の打ちかけ")
    draw(2, identified("b"))

    putOverviews(2)
    putOverviews(2, 1)
    draw(1, { kind: "starting" })

    expect(draftText()).toBe("")
  })
})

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
