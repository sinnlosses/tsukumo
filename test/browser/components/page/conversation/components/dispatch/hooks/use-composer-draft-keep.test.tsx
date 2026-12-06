import { act } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import {
  draftOnSessionChange,
  saveSessionDraft,
} from "../../../../../../../../src/browser/components/page/conversation/domain/composer-draft-storage.ts"
import { EMPTY_DRAFT } from "../../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import type { SessionState } from "../../../../../../../../src/shared/session/session-state.ts"
import { checkedSessionId } from "../../../../../../../fixture/session-id.ts"
import { putState, stateWith } from "../../../../../../session-store.ts"
import {
  key,
  press,
  registerComposerCleanup,
  renderUseComposer,
  type,
} from "./use-composer-fixture.ts"

/**
 * `<Composer>` を描かずに、セッションが変わるときの打ちかけの保存と入力欄への戻し方だけを測る。
 * フィクスチャはすべて手で書いた架空のもの
 */

registerComposerCleanup()

/** `sessionId` に保存してある打ちかけの文面（無ければ空文字）。画面を開いた直後に空の入力欄へ戻る下書きで読む。 */
function savedText(sessionId: string): string {
  return draftOnSessionChange(undefined, checkedSessionId(sessionId), EMPTY_DRAFT)?.text ?? ""
}

describe("useComposer の打ちかけの保存", () => {
  const identified = (sessionId: string): SessionState =>
    stateWith({ session: { kind: "identified", sessionId: checkedSessionId(sessionId) } })
  const startingState = stateWith({ session: { kind: "starting" } })

  it("A から B へ変わると A の打ちかけを A に保ち、入力欄を B の下書き（無ければ空）にする", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")

    act(() => {
      putState(identified("b"))
    })
    expect(result.current.input.draft.text).toBe("")

    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft.text).toBe("Aの打ちかけ")
  })

  it("新しいセッション（A から未確定を経て B）でも A の打ちかけは B に残らない", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")

    act(() => {
      putState(startingState)
    })
    act(() => {
      putState(identified("b"))
    })
    expect(result.current.input.draft.text).toBe("")

    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft.text).toBe("Aの打ちかけ")
  })

  it("A から未確定に変わると入力欄を空にして A の打ちかけを A に保ち、A に戻ると戻る", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")

    act(() => {
      putState(startingState)
    })
    expect(result.current.input.draft.text).toBe("")
    expect(savedText("a")).toBe("Aの打ちかけ")

    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft.text).toBe("Aの打ちかけ")
  })

  it("未確定のあいだに打った字は A に保たれず、決まった B のものになる", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")
    act(() => {
      putState(startingState)
    })
    type(result, "Bのための字")

    act(() => {
      putState(identified("b"))
    })
    expect(result.current.input.draft.text).toBe("Bのための字")
    expect(savedText("a")).toBe("Aの打ちかけ")
  })

  it("未確定のあいだに送って空のまま B が決まっても、A の保存済みは消えない", () => {
    const { result } = renderUseComposer(identified("a"))
    type(result, "Aの打ちかけ")
    act(() => {
      putState(startingState)
    })
    type(result, "送る字")
    press(result, key("Enter", { meta: true }))
    act(() => {
      putState(identified("b"))
    })

    expect(result.current.input.draft.text).toBe("")
    expect(savedText("a")).toBe("Aの打ちかけ")
  })

  it.each([
    ["入力欄が空なら保存済みを戻す", undefined, { text: "保存済み", caret: 2 }],
    ["入力欄に字があれば触らない", "いま打った字", { text: "いま打った字", caret: 6 }],
  ])("最初にセッションが決まったとき、%s", (_, typed, expected) => {
    saveSessionDraft(checkedSessionId("a"), { text: "保存済み", caret: 2 })
    const { result } = renderUseComposer(startingState)
    if (typed !== undefined) {
      type(result, typed)
    }
    act(() => {
      putState(identified("a"))
    })
    expect(result.current.input.draft).toEqual(expected)
  })
})
