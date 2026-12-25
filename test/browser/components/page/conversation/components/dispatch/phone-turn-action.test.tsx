import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { PhoneTurnAction } from "../../../../../../../src/browser/components/page/conversation/components/dispatch/turn-status.tsx"
import { useComposerDraft } from "../../../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import { useInquiryDraft } from "../../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import { useSession } from "../../../../../../../src/browser/stores/session.ts"
import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import { type CommandSpy, putSession } from "../../../../../session-store.ts"

afterEach(() => {
  cleanup()
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
})

function renderAction(
  stateOverrides: Partial<SessionState>,
  dispatch: CommandSpy = () => {},
): void {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, dispatch)
  render(<PhoneTurnAction />)
}

const RUNNING = { turn: { kind: "running", startedAt: 0 } } satisfies Partial<SessionState>

/** 架空の質問（答え待ち）。 */
const QUESTION_PENDING = {
  kind: "question",
  id: "ask-question",
  questions: [
    {
      header: "架空の選択",
      text: "架空の質問",
      multiSelect: false,
      options: [{ label: "A案", description: "架空の説明A", preview: undefined }],
    },
  ],
  briefs: [],
  imageSizes: [],
  unshelvedImages: [],
  askedAt: 0,
} satisfies StampedPendingAsk

function typeDraft(text: string): void {
  act(() => {
    useComposerDraft.getState().replaceDraft({ text, caret: text.length })
  })
}

describe("PhoneTurnAction", () => {
  it("進行中は ■ で、押すと札が開き、「止める」で interrupt を1回送る", () => {
    const calls: unknown[] = []
    renderAction(RUNNING, (command) => calls.push(command))

    fireEvent.click(screen.getByRole("button", { name: "中断する" }))
    expect(calls).toEqual([])
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "続ける" }))
    fireEvent.click(screen.getByRole("button", { name: "止める" }))

    expect(calls).toEqual([{ procedure: "session.interrupt" }])
    expect(screen.queryByRole("button", { name: "続ける" })).toBeNull()
  })

  it("サーバと切れているあいだ ■ は押せず、押しても札を開かない。繋ぎ直すと押せる", () => {
    const calls: unknown[] = []
    renderAction(RUNNING, (command) => calls.push(command))
    act(() => {
      useSession.getState().setConnection("closed")
    })

    const ask = screen.getByRole("button", { name: "中断する" })
    expect(ask.getAttribute("aria-disabled")).toBe("true")
    expect(ask.title).toBe("サーバとつながっていません")
    fireEvent.click(ask)
    expect(screen.queryByRole("button", { name: "止める" })).toBeNull()

    act(() => {
      useSession.getState().setConnection("open")
    })
    expect(ask.getAttribute("aria-disabled")).not.toBe("true")
    expect(ask.title).toBe("中断する")
    fireEvent.click(ask)
    fireEvent.click(screen.getByRole("button", { name: "止める" }))
    expect(calls).toEqual([{ procedure: "session.interrupt" }])
  })

  it("札を開いたまま切れると「止める」は押せず、押しても送らず札も閉じない", () => {
    const calls: unknown[] = []
    renderAction(RUNNING, (command) => calls.push(command))
    fireEvent.click(screen.getByRole("button", { name: "中断する" }))
    act(() => {
      useSession.getState().setConnection("closed")
    })

    const stop = screen.getByRole("button", { name: "止める" })
    expect(stop.getAttribute("aria-disabled")).toBe("true")
    expect(stop.title).toBe("サーバとつながっていません")
    fireEvent.click(stop)
    expect(calls).toEqual([])
    expect(screen.getByRole("button", { name: "続ける" })).toBeDefined()

    act(() => {
      useSession.getState().setConnection("open")
    })
    fireEvent.click(stop)
    expect(calls).toEqual([{ procedure: "session.interrupt" }])
  })

  it("「続ける」と Esc は何も送らず札を閉じる", () => {
    const calls: unknown[] = []
    renderAction(RUNNING, (command) => calls.push(command))

    fireEvent.click(screen.getByRole("button", { name: "中断する" }))
    fireEvent.click(screen.getByRole("button", { name: "続ける" }))
    expect(screen.queryByRole("button", { name: "止める" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "中断する" }))
    fireEvent.keyDown(screen.getByRole("button", { name: "続ける" }), { key: "Escape" })
    expect(screen.queryByRole("button", { name: "止める" })).toBeNull()
    expect(calls).toEqual([])
  })

  it("進行中でなければ ↑ で、打った字が無いあいだは押せず、打つと押せる", () => {
    renderAction({})
    const send = typedElement(
      screen.getByRole("button", { name: "送信" }),
      HTMLButtonElement,
      "送信ボタン",
    )
    expect(send.type).toBe("submit")
    expect(send.getAttribute("aria-disabled")).toBe("true")
    expect(screen.queryByRole("button", { name: "中断する" })).toBeNull()

    act(() => {
      useComposerDraft.getState().replaceDraft({ text: "架空の依頼", caret: 5 })
    })

    expect(send.getAttribute("aria-disabled")).not.toBe("true")
  })

  it("バックグラウンドタスクだけが残っているときは ↑ のまま", () => {
    renderAction({
      turn: { kind: "finished", startedAt: 0, finishedAt: 1000, ending: { kind: "ended" } },
      backgroundTasks: [
        { taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" },
      ],
    })

    expect(screen.getByRole("button", { name: "送信" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "中断する" })).toBeNull()
  })

  it("仕事の進行中に字があると ↑ で送信でき、字を消すと ■ に戻る", () => {
    renderAction(RUNNING)

    typeDraft("架空の依頼")

    const send = typedElement(
      screen.getByRole("button", { name: "送信" }),
      HTMLButtonElement,
      "送信ボタン",
    )
    expect(send.type).toBe("submit")
    expect(send.getAttribute("aria-disabled")).not.toBe("true")
    expect(screen.queryByRole("button", { name: "中断する" })).toBeNull()

    typeDraft("")

    expect(screen.getByRole("button", { name: "中断する" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "送信" })).toBeNull()
  })

  it("雑談の進行中は字があっても ■", () => {
    renderAction({ ...RUNNING, chatMode: true })

    typeDraft("架空の依頼")

    expect(screen.getByRole("button", { name: "中断する" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "送信" })).toBeNull()
  })

  it("進行中でも質問の答え待ちは「答える」の ↑ で、■ は出ない", () => {
    renderAction({ ...RUNNING, pending: [QUESTION_PENDING] })

    expect(screen.getByRole("button", { name: "答える" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "中断する" })).toBeNull()
  })

  it("札を開いたまま字を入れると札が閉じ、字を消しても開き直らない", () => {
    renderAction(RUNNING)
    fireEvent.click(screen.getByRole("button", { name: "中断する" }))

    typeDraft("架空の依頼")

    expect(screen.queryByRole("button", { name: "止める" })).toBeNull()

    typeDraft("")

    expect(screen.queryByRole("button", { name: "止める" })).toBeNull()
  })

  it("↑ から ■ に替わって 800ms は押しても札を開かない", () => {
    vi.useFakeTimers()
    try {
      renderAction(RUNNING)
      typeDraft("架空の依頼")
      typeDraft("")

      fireEvent.click(screen.getByRole("button", { name: "中断する" }))
      expect(screen.queryByRole("button", { name: "止める" })).toBeNull()

      act(() => {
        vi.advanceTimersByTime(800)
      })
      fireEvent.click(screen.getByRole("button", { name: "中断する" }))
      expect(screen.getByRole("button", { name: "止める" })).toBeDefined()
    } finally {
      vi.useRealTimers()
    }
  })
})
