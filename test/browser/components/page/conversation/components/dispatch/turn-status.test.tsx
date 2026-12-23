import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TurnStatus } from "../../../../../../../src/browser/components/page/conversation/components/dispatch/turn-status.tsx"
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
import { PERMISSION_PENDING } from "./composer-pending-harness.ts"

afterEach(() => {
  cleanup()
  // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
})

/** 知らせの `status`。Astryx のボタンが置く空の `status`（読み上げ用の領域）は数えない。 */
function statusNotice(): HTMLElement {
  const found = screen.queryAllByRole("status").find((live) => live.textContent !== "")
  return typedElement(found ?? null, HTMLElement, "知らせ")
}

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

function renderTurnStatus(
  stateOverrides: Partial<SessionState>,
  dispatch: CommandSpy = () => {},
): void {
  putSession({ ...INITIAL_SESSION_STATE, ...stateOverrides }, dispatch)
  render(
    <TurnStatus
      newSession={{
        variant: "secondary",
        disabled: false,
        title: NEW_SESSION_NAME,
        onStart: () => {},
      }}
    />,
  )
}

const NEW_SESSION_NAME = "新しいセッションを始める"

describe("TurnStatus", () => {
  it("(4) 仕事のターンが進行中のとき「新規」の席が「中断」になり、円は字が無ければ押せない「送信」のまま", () => {
    const calls: unknown[] = []
    renderTurnStatus({ turn: { kind: "running", startedAt: 0 } }, (command) => calls.push(command))

    expect(screen.queryByRole("button", { name: NEW_SESSION_NAME })).toBeNull()
    expect(screen.getByRole("button", { name: "送信" }).getAttribute("aria-disabled")).toBe("true")

    fireEvent.click(screen.getByRole("button", { name: "中断" }))

    expect(calls).toEqual([{ procedure: "session.interrupt" }])
  })

  it("(4) 雑談のターンが進行中のときは円が「中断」になり、席は「新規」のまま", () => {
    const calls: unknown[] = []
    renderTurnStatus({ chatMode: true, turn: { kind: "running", startedAt: 0 } }, (command) =>
      calls.push(command),
    )

    expect(screen.getByRole("button", { name: NEW_SESSION_NAME })).toBeDefined()
    expect(screen.queryByRole("button", { name: "送信" })).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "中断" }))

    expect(calls).toEqual([{ procedure: "session.interrupt" }])
  })

  it("仕事の許可の答え待ちでも、席は「中断」になる", () => {
    renderTurnStatus({ turn: { kind: "running", startedAt: 0 }, pending: [PERMISSION_PENDING] })

    expect(screen.getByRole("button", { name: "中断" })).toBeDefined()
    expect(screen.getByRole("button", { name: "送信" })).toBeDefined()
  })

  it("サーバと切れているあいだ「中断」は押せず、押しても送らない。繋ぎ直すと押せる", () => {
    const calls: unknown[] = []
    renderTurnStatus({ turn: { kind: "running", startedAt: 0 } }, (command) => calls.push(command))
    act(() => {
      useSession.getState().setConnection("closed")
    })

    const button = screen.getByRole("button", { name: "中断" })
    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(button.title).toBe("サーバとつながっていません")
    fireEvent.click(button)
    expect(calls).toEqual([])

    act(() => {
      useSession.getState().setConnection("open")
    })
    expect(button.getAttribute("aria-disabled")).not.toBe("true")
    expect(button.title).toBe("中断（⌘.）")
    fireEvent.click(button)
    expect(calls).toEqual([{ procedure: "session.interrupt" }])
  })

  it("サーバと切れているあいだ「送信」の title は切れていることを言う", () => {
    renderTurnStatus({})
    act(() => {
      useSession.getState().setConnection("closed")
    })

    expect(screen.getByRole("button", { name: "送信" }).title).toBe("サーバとつながっていません")
  })

  it("サーバに断られた URL では「送信」の title が、開けないことを言う", () => {
    renderTurnStatus({})
    act(() => {
      useSession.getState().setConnection("refused")
    })

    const button = screen.getByRole("button", { name: "送信" })
    expect(button.title).toBe("この URL では開けません")
    expect(button.getAttribute("aria-disabled")).toBe("true")
  })

  it("仕事のときは、経過時間も再試行中の知らせも行に出さない", () => {
    renderTurnStatus({
      turn: { kind: "running", startedAt: 0 },
      apiTrouble: {
        kind: "retrying",
        at: 0,
        attempt: 2,
        maxRetries: 10,
        retryDelayMs: 4000,
        errorStatus: 529,
        error: "overloaded",
      },
    })

    expect(screen.queryByText("経過")).toBeNull()
    expect(screen.queryAllByRole("status").filter((live) => live.textContent !== "")).toEqual([])
  })

  it("雑談でまだ依頼が無いあいだは経過を出さない。利用上限の知らせは出す", () => {
    renderTurnStatus({ chatMode: true })
    expect(screen.queryByText("経過")).toBeNull()
    expect(screen.queryByText("-")).toBeNull()
    cleanup()

    renderTurnStatus({
      chatMode: true,
      rateLimit: { kind: "rejected", bucket: "five-hour", resetsAt: 0 },
    })
    expect(screen.queryByText("経過")).toBeNull()
    expect(statusNotice().textContent).toContain("利用上限")
  })

  it("(5) 経過時間は running の起点から数え、ラベルは「経過」（進行中）", () => {
    const now = 1_700_000_010_000
    const clock = vi
      .spyOn(Temporal.Now, "instant")
      .mockReturnValue(Temporal.Instant.fromEpochMilliseconds(now))
    try {
      renderTurnStatus({ chatMode: true, turn: { kind: "running", startedAt: now - 5_000 } })

      expect(screen.getByText("経過")).toBeDefined()
      expect(screen.getByText("5秒")).toBeDefined()
    } finally {
      clock.mockRestore()
    }
  })

  it("(5) finished になると経過時間が止まり、ラベルが「所要」に変わる", () => {
    renderTurnStatus({
      chatMode: true,
      turn: { kind: "finished", startedAt: 0, finishedAt: 125_000, ending: { kind: "ended" } },
    })

    expect(screen.getByText("所要")).toBeDefined()
    expect(screen.getByText("2分05秒")).toBeDefined()
  })

  it("finished でもバックグラウンドタスクが残っていれば「所要」にならず「経過」のまま now まで数え続ける", () => {
    const now = 1_700_000_010_000
    const clock = vi
      .spyOn(Temporal.Now, "instant")
      .mockReturnValue(Temporal.Instant.fromEpochMilliseconds(now))
    try {
      renderTurnStatus({
        chatMode: true,
        turn: {
          kind: "finished",
          startedAt: now - 5_000,
          finishedAt: now - 4_000,
          ending: { kind: "ended" },
        },
        backgroundTasks: [
          { taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" },
        ],
      })

      expect(screen.getByText("経過")).toBeDefined()
      expect(screen.queryByText("所要")).toBeNull()
      expect(screen.getByText("5秒")).toBeDefined()
    } finally {
      clock.mockRestore()
    }
  })

  it("質問に答えている間は、ターンが進行中でもボタンが「答える」（type=submit）", () => {
    const calls: unknown[] = []
    renderTurnStatus(
      { turn: { kind: "running", startedAt: 0 }, pending: [QUESTION_PENDING] },
      (command) => calls.push(command),
    )

    const button = typedElement(
      screen.getByRole("button", { name: "答える" }),
      HTMLButtonElement,
      "ボタン",
    )
    expect(button.type).toBe("submit")
    expect(screen.getByRole("button", { name: NEW_SESSION_NAME })).toBeDefined()

    fireEvent.click(button)

    expect(calls).toEqual([])
  })

  it("質問に答えている間、自由入力の字が無ければ「答える」を塗らず、字を打つと塗る", () => {
    renderTurnStatus({ turn: { kind: "running", startedAt: 0 }, pending: [QUESTION_PENDING] })

    const answer = screen.getByRole("button", { name: "答える" })
    expect(answer.dataset["emphasis"]).toBe("quiet")
    expect(answer.getAttribute("aria-disabled")).not.toBe("true")

    act(() => {
      useComposerDraft.getState().replaceDraft({ text: "架空の自由な答え", caret: 8 })
    })

    expect(answer.dataset["emphasis"]).toBe("solid")
  })

  it("答え待ちが無ければ「送信」は塗る。仕事の「送信」の title だけが、補足メッセージと ⌘⇧⏎ の新しい依頼を案内する", () => {
    renderTurnStatus({})
    expect(screen.getByRole("button", { name: "送信" }).dataset["emphasis"]).toBe("solid")
    expect(screen.getByRole("button", { name: "送信" }).title).toBe(
      "⌘⏎ で送る（作業中は止めずに届く）· ⌘⇧⏎ で新しい依頼として送る",
    )
    cleanup()

    renderTurnStatus({ chatMode: true })
    expect(screen.getByRole("button", { name: "送信" }).title).toBe("⌘⏎ で送る")
  })

  it("答え待ちが無ければ、打った字が無い（空白だけを含む）あいだ「送信」は押せず、打つと押せる", () => {
    renderTurnStatus({})
    const send = typedElement(
      screen.getByRole("button", { name: "送信" }),
      HTMLButtonElement,
      "送信ボタン",
    )
    expect(send.getAttribute("aria-disabled")).toBe("true")

    act(() => {
      useComposerDraft.getState().replaceDraft({ text: "  \n", caret: 3 })
    })
    expect(send.getAttribute("aria-disabled")).toBe("true")

    act(() => {
      useComposerDraft.getState().replaceDraft({ text: "架空の依頼", caret: 5 })
    })
    expect(send.getAttribute("aria-disabled")).not.toBe("true")
  })

  describe("API の知らせ（docs/architecture/display/input-box.md「入力欄」）", () => {
    it("失敗で終わったターンは「所要」ではなく「失敗」と理由の字を出す（色だけに頼らない）", () => {
      renderTurnStatus({
        chatMode: true,
        turn: {
          kind: "finished",
          startedAt: 0,
          finishedAt: 12_000,
          ending: { kind: "failed", failure: { kind: "api-error", error: "overloaded" } },
        },
      })

      expect(screen.getByText("失敗")).toBeDefined()
      expect(screen.queryByText("所要")).toBeNull()
      const notice = statusNotice()
      expect(notice.textContent).toBe("API が混んでいて受け付けなかった")
      expect(notice.title).toBe("失敗で終わった: API が混んでいて受け付けなかった（overloaded）")
    })

    it("仕事のときは、失敗で終わったターンの理由を行に出さない", () => {
      renderTurnStatus({
        turn: {
          kind: "finished",
          startedAt: 0,
          finishedAt: 12_000,
          ending: { kind: "failed", failure: { kind: "api-error", error: "server_error" } },
        },
      })

      expect(screen.queryAllByRole("status").filter((live) => live.textContent !== "")).toEqual([])
    })

    it("雑談のとき、進行中に呼び直しを待っているあいだは「再試行中 n/m」を出し、理由と待ち時間は title で読ませる", () => {
      renderTurnStatus({
        chatMode: true,
        turn: { kind: "running", startedAt: 0 },
        apiTrouble: {
          kind: "retrying",
          at: 0,
          attempt: 2,
          maxRetries: 10,
          retryDelayMs: 4000,
          errorStatus: 529,
          error: "overloaded",
        },
      })

      const notice = statusNotice()
      expect(notice.textContent).toBe("再試行中 2/10")
      expect(notice.title).toBe("API が混んでいる（529）。4秒おいて呼び直す")
    })

    it("利用上限に達していれば、戻る時刻を添えて出す（失敗の理由より強い）", () => {
      const now = Temporal.ZonedDateTime.from("2026-09-24T12:00:00[UTC]")
      const clock = vi.spyOn(Temporal.Now, "instant").mockReturnValue(now.toInstant())
      const zone = vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue("UTC")
      try {
        renderTurnStatus({
          chatMode: true,
          turn: {
            kind: "finished",
            startedAt: 0,
            finishedAt: 1000,
            ending: { kind: "failed", failure: { kind: "api-error", error: "rate_limit" } },
          },
          rateLimit: {
            kind: "rejected",
            bucket: "five-hour",
            resetsAt: now.add({ hours: 6 }).epochMilliseconds,
          },
        })

        const notice = statusNotice()
        expect(notice.textContent).toBe("利用上限 18:00まで")
        expect(notice.title).toBe("5時間枠の利用上限に達した。18:00に戻る")
        expect(screen.getByText("失敗")).toBeDefined()
      } finally {
        clock.mockRestore()
        zone.mockRestore()
      }
    })
  })
})
