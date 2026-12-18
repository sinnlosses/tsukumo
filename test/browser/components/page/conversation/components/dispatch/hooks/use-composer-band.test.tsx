import { act, cleanup, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import type { ComposerKey } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/domain/composer-surface.ts"
import { useComposer } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/hooks/use-composer.ts"
import { useComposerDraft } from "../../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useFavorVisibility } from "../../../../../../../../src/browser/components/page/conversation/stores/favor-visibility.ts"
import {
  nextStepCardsShown,
  useNextStepCards,
} from "../../../../../../../../src/browser/components/page/conversation/stores/next-step-card-list.ts"
import { startNewSession } from "../../../../../../../../src/browser/stores/new-session-return.ts"
import { useSession } from "../../../../../../../../src/browser/stores/session.ts"
import type { SessionRecord } from "../../../../../../../../src/shared/session/session-record.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../../src/shared/session/session-state.ts"
import { setPageUrl } from "../../../../../../../dom-setup.ts"
import { checkedSessionId } from "../../../../../../../fixture/session-id.ts"
import { requestRecord } from "../../../../../../../fixture/session-record.ts"
import { stubPhoneWidth } from "../../../../../../phone-width.ts"
import { queryClientWrapper } from "../../../../../../query-client.tsx"
import { advanceState, putSession, putState, stateWith } from "../../../../../../session-store.ts"

/**
 * `<Composer>` を描かずに、入力欄の上の帯の出し分けだけを測る。
 * フィクスチャはすべて手で書いた架空のもの
 */

beforeEach(() => {
  useFavorVisibility.setState(useFavorVisibility.getInitialState(), true)
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
  useFavorVisibility.setState(useFavorVisibility.getInitialState(), true)
  useNextStepCards.setState(useNextStepCards.getInitialState(), true)
  setPageUrl("http://127.0.0.1/")
})

function renderUseComposer(stateOverrides: Partial<SessionState> = {}): {
  readonly result: { readonly current: ReturnType<typeof useComposer> }
} {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, () => {})
  const { result } = renderHook(() => useComposer(), { wrapper: queryClientWrapper() })
  return { result }
}

function type(result: { readonly current: ReturnType<typeof useComposer> }, value: string): void {
  act(() => {
    result.current.input.onChange({ text: value, caret: value.length })
  })
}

function pressSendKey(result: { readonly current: ReturnType<typeof useComposer> }): void {
  const pressed: ComposerKey = {
    key: "Enter",
    ctrlKey: false,
    metaKey: true,
    shiftKey: false,
    keyCode: 0,
    isComposing: false,
    preventDefault: () => {},
  }
  act(() => {
    result.current.input.onKeyDown(pressed)
  })
}

describe("useComposer のお願いの帯", () => {
  it("お願いがあり見えていないと favor、見えると none", () => {
    const { result } = renderUseComposer()
    expect(result.current.band.kind).toBe("none")

    act(() => {
      useFavorVisibility.getState().attach("favor-a")
    })
    expect(result.current.band.kind).toBe("favor")

    act(() => {
      useFavorVisibility.getState().setVisible(true)
    })
    expect(result.current.band.kind).toBe("none")
  })

  it("切断の帯はお願いの帯より先に出す", () => {
    const { result } = renderUseComposer()
    act(() => {
      useFavorVisibility.getState().attach("favor-a")
      useSession.getState().setConnection("closed")
    })
    act(() => {
      useSession.getState().setConnection("connecting")
    })

    expect(result.current.band.kind).toBe("disconnected")
    expect(result.current.band).toMatchObject({ text: expect.stringContaining("起こし直した") })
  })

  it("サーバに断られた URL の帯は、切断の文ではなく、この URL では開けないと言う", () => {
    const { result } = renderUseComposer()
    act(() => {
      useSession.getState().setConnection("refused")
    })

    expect(result.current.band).toMatchObject({
      kind: "disconnected",
      text: expect.stringContaining("この URL では開けません"),
    })
    expect(result.current.band).not.toMatchObject({ text: expect.stringContaining("起こし直した") })
  })

  it("localhost で開いたページの切断の帯は、127.0.0.1 の URL で開き直すよう案内する", () => {
    setPageUrl("http://localhost:7327/?t=fictional-token")
    const { result } = renderUseComposer()
    act(() => {
      useSession.getState().setConnection("closed")
    })

    const band = result.current.band
    if (band.kind !== "disconnected") {
      throw new Error("切断の帯が出ていない")
    }
    expect(band.text).toContain("localhost")
    expect(band.text).toContain("127.0.0.1")
    expect(band.text).not.toContain("起こし直した")
  })

  it("依頼を送ると none になる", () => {
    const { result } = renderUseComposer()
    act(() => {
      useFavorVisibility.getState().attach("favor-a")
    })
    type(result, "架空の依頼")

    pressSendKey(result)

    expect(result.current.band.kind).toBe("none")
  })

  it("依頼を送ると区画「次の一手」を消す", () => {
    const { result } = renderUseComposer()
    attachNextSteps()
    type(result, "架空の依頼")

    pressSendKey(result)

    expect(nextStepCardsShown(useNextStepCards.getState())).toBe(false)
  })

  it("上限を超えて送らなかった依頼では、区画「次の一手」を消さない", () => {
    const { result } = renderUseComposer()
    attachNextSteps()
    type(result, "あ".repeat(20_001))

    pressSendKey(result)

    expect(result.current.band.kind).toBe("prompt-too-long")
    expect(nextStepCardsShown(useNextStepCards.getState())).toBe(true)
  })

  it("区画「次の一手」が出ていても、お願いの知らせは入力欄の上の帯に出る", () => {
    const { result } = renderUseComposer()
    attachNextSteps()
    act(() => {
      useFavorVisibility.getState().attach("favor-a")
    })

    expect(result.current.band.kind).toBe("favor")
  })

  it("onJump は欄を見える範囲へ送る", () => {
    const { result } = renderUseComposer()
    act(() => {
      useFavorVisibility.getState().attach("favor-a")
    })
    const target = document.createElement("div")
    target.id = "favor-a"
    const scrolled: (boolean | ScrollIntoViewOptions | undefined)[] = []
    target.scrollIntoView = (options) => {
      scrolled.push(options)
    }
    document.body.append(target)

    const band = result.current.band
    if (band.kind !== "favor") {
      throw new Error("favor の帯が出ていない")
    }
    band.onJump()
    target.remove()

    expect(scrolled).toEqual([{ block: "start" }])
  })
})

describe("useComposer の戻る帯", () => {
  it("やり取りのあるセッションから始めると、新しいセッションの姿が届いてから件数を添えて出す", () => {
    const { result } = renderPrevious([requestRecord({ turnId: 3 })], 1)
    act(() => {
      startNewSession({ focusBand: false })
    })
    expect(result.current.band.kind).toBe("none")

    arriveNewSession()

    expect(result.current.band).toMatchObject({
      kind: "new-session-return",
      text: "新しいセッションを始めた（前のやり取り 2 件はセッションに残る）",
    })
  })

  it("前のセッションにやり取りが無ければ出さない", () => {
    const { result } = renderPrevious([])
    startAndArrive()

    expect(result.current.band.kind).toBe("none")
  })

  it("入力欄から依頼を送ると消える", () => {
    const { result } = renderPrevious([requestRecord()])
    startAndArrive()
    type(result, "架空の依頼")

    pressSendKey(result)

    expect(result.current.band.kind).toBe("none")
  })

  it("別の道で送った依頼が記録に入ると消える", () => {
    const { result } = renderPrevious([requestRecord()])
    startAndArrive()

    act(() => {
      advanceState(stateWith({ records: [requestRecord()] }))
    })

    expect(result.current.band.kind).toBe("none")
  })

  it("別のセッションへ切り替えると消え、前のセッションへ戻っても出し直さない", () => {
    const { result } = renderPrevious([requestRecord()])
    startAndArrive()

    arriveNewSession()
    expect(result.current.band.kind).toBe("none")

    act(() => {
      putState(stateWith({ session: { kind: "identified", sessionId: PREVIOUS_ID } }))
    })
    expect(result.current.band.kind).toBe("none")
  })

  it("終了の帯より後で、/clear の止めより先に出す", () => {
    const { result } = renderPrevious([requestRecord()])
    startAndArrive()
    type(result, "/clear 架空の続き")
    pressSendKey(result)

    expect(result.current.band.kind).toBe("new-session-return")

    act(() => {
      advanceState(stateWith({ endedReason: "架空の理由" }))
    })
    expect(result.current.band.kind).toBe("ended")
  })

  it("狭い画面でも出す", () => {
    stubPhoneWidth(true)
    const { result } = renderPrevious([requestRecord()])
    startAndArrive()

    expect(result.current.band.kind).toBe("new-session-return")
  })
})

const PREVIOUS_ID = checkedSessionId("previous")

function renderPrevious(
  records: readonly SessionRecord[],
  droppedTurnCount = 0,
): ReturnType<typeof renderUseComposer> {
  return renderUseComposer({
    session: { kind: "identified", sessionId: PREVIOUS_ID },
    records,
    droppedTurnCount,
  })
}

function startAndArrive(): void {
  act(() => {
    startNewSession({ focusBand: false })
  })
  arriveNewSession()
}

function arriveNewSession(): void {
  act(() => {
    putState(stateWith({}))
  })
}

function attachNextSteps(): void {
  act(() => {
    useNextStepCards.getState().attach("1:0")
  })
}
