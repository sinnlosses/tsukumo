import { act, fireEvent, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { SessionState } from "../../../../../../../src/shared/session/session-state.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { renderComposer, resetComposerTest, textArea } from "../../../../../composer-harness.tsx"
import { putState, stateWith } from "../../../../../session-store.ts"

afterEach(() => {
  resetComposerTest()
})

describe("Composer", () => {
  describe("中断を押して円が送信に替わった直後", () => {
    const STARTED_AT = 1_000
    const DRAFT = "架空の下書き"

    afterEach(() => {
      vi.useRealTimers()
    })

    /** 実行中に下書きを打って「中断」を押し、同じターンが終わって円が「送信」に替わるところまで進める。 */
    function interruptWithDraft(calls: unknown[]): void {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
      renderComposer({ turn: { kind: "running", startedAt: STARTED_AT } }, (command) =>
        calls.push(command),
      )
      fireEvent.change(textArea(), { target: { value: DRAFT } })
      fireEvent.click(screen.getByRole("button", { name: "中断" }))
      act(() => {
        putState(
          stateWith({
            turn: {
              kind: "finished",
              startedAt: STARTED_AT,
              finishedAt: 2_000,
              ending: { kind: "ended" },
            },
          }),
        )
      })
    }

    it("同じ円をもう一度押しても下書きを送らず、欄に残す", () => {
      const calls: unknown[] = []
      interruptWithDraft(calls)

      fireEvent.click(screen.getByRole("button", { name: "送信" }))

      expect(calls).toEqual([{ procedure: "session.interrupt" }])
      expect(textArea().value).toBe(DRAFT)
    })

    it("800ms 過ぎてからの押下は送る", () => {
      const calls: unknown[] = []
      interruptWithDraft(calls)

      act(() => {
        vi.advanceTimersByTime(800)
      })
      fireEvent.click(screen.getByRole("button", { name: "送信" }))

      expect(calls).toEqual([
        { procedure: "session.interrupt" },
        {
          procedure: "session.prompt",
          text: DRAFT,
          images: [],
          documents: [],
          routing: "aside-when-background",
        },
      ])
    })

    it("Command+Enter は直後でも送る", () => {
      const calls: unknown[] = []
      interruptWithDraft(calls)

      fireEvent.keyDown(textArea(), { key: "Enter", metaKey: true })

      expect(calls).toEqual([
        { procedure: "session.interrupt" },
        {
          procedure: "session.prompt",
          text: DRAFT,
          images: [],
          documents: [],
          routing: "aside-when-background",
        },
      ])
    })
  })

  describe("送信を押して円が中断に替わった直後", () => {
    type SendScene = {
      readonly before: Partial<SessionState>
      readonly after: Partial<SessionState>
    }

    const STARTED_AT = 1_000
    const DRAFT = "架空の下書き"
    const FINISHED_TURN = {
      kind: "finished",
      startedAt: STARTED_AT,
      finishedAt: 2_000,
      ending: { kind: "ended" },
    } as const satisfies SessionState["turn"]
    const BACKGROUND_TASKS = [
      { taskId: checkedTaskId("task-1"), kind: "agent", description: "架空の委譲" },
    ] as const satisfies SessionState["backgroundTasks"]
    const NEW_REQUEST = {
      before: { turn: FINISHED_TURN },
      after: { turn: { kind: "running", startedAt: 3_000 } },
    } as const satisfies SendScene
    // バックグラウンドタスクが残っていると依頼は脇の話になり、終わったターンの startedAt を引き継ぐ。
    const ASIDE = {
      before: { turn: FINISHED_TURN, backgroundTasks: BACKGROUND_TASKS },
      after: {
        turn: { kind: "running", startedAt: STARTED_AT },
        backgroundTasks: BACKGROUND_TASKS,
      },
    } as const satisfies SendScene

    afterEach(() => {
      vi.useRealTimers()
    })

    /** 終わったターンのあとで下書きを打って「送信」を押し、サーバが依頼を受けて円が「中断」に替わるところまで進める。 */
    function sendWithDraft(scene: SendScene, calls: unknown[]): void {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
      renderComposer(scene.before, (command) => calls.push(command))
      fireEvent.change(textArea(), { target: { value: DRAFT } })
      fireEvent.click(screen.getByRole("button", { name: "送信" }))
      act(() => {
        putState(stateWith(scene.after))
      })
    }

    it.each([
      ["新しい依頼", NEW_REQUEST],
      ["startedAt を引き継ぐ脇の話", ASIDE],
    ] as const)("%sでは、同じ円をもう一度押しても中断を送らない", (_, scene) => {
      const calls: unknown[] = []
      sendWithDraft(scene, calls)

      fireEvent.click(screen.getByRole("button", { name: "中断" }))

      expect(calls).toEqual([
        {
          procedure: "session.prompt",
          text: DRAFT,
          images: [],
          documents: [],
          routing: "aside-when-background",
        },
      ])
    })

    it("800ms 過ぎてからの押下は中断を送る", () => {
      const calls: unknown[] = []
      sendWithDraft(ASIDE, calls)

      act(() => {
        vi.advanceTimersByTime(800)
      })
      fireEvent.click(screen.getByRole("button", { name: "中断" }))

      expect(calls).toEqual([
        {
          procedure: "session.prompt",
          text: DRAFT,
          images: [],
          documents: [],
          routing: "aside-when-background",
        },
        { procedure: "session.interrupt" },
      ])
    })
  })
})
