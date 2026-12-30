import { act } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../../../src/browser/features/report/markdown.tsx"
import { useSession } from "../../../../../../../src/browser/stores/session.ts"
import type { TurnOutcome } from "../../../../../../../src/shared/session-driver/turn-failure.ts"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import { renderMainViewOf } from "../../../../../../fixture/main-view.tsx"
import { reportEvent } from "../../../../../../fixture/report-event.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { stateAfter } from "../../../../../../fixture/work-strip-event.ts"
import { stubMediaQuery } from "../../../../../phone-width.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, "getAnimations")
})

const REQUEST = requestEvent("架空の依頼")
const SPEECH = {
  kind: "speech",
  text: "架空の途中のセリフ",
  expression: "default",
} as const satisfies SessionEvent
const CLOSING_SPEECH = {
  kind: "speech",
  text: "架空の締めのセリフ",
  expression: "proud",
} as const satisfies SessionEvent
const FINISHED = {
  kind: "turn-finished",
  outcome: { kind: "completed" },
} as const satisfies SessionEvent
const BACKGROUND = {
  kind: "background-tasks-changed",
  tasks: [{ taskId: checkedTaskId("fake-bg-1"), kind: "shell", description: "架空の待ち" }],
} as const satisfies SessionEvent
const NO_BACKGROUND = {
  kind: "background-tasks-changed",
  tasks: [],
} as const satisfies SessionEvent

/** 1枚の描画にまとまって届いたイベントを流す。 */
function receive(...events: readonly SessionEvent[]): void {
  act(() => {
    useSession.getState().receive({
      type: "events",
      events: events.map((event) => ({ at: 0, event })),
    })
  })
}

/** やり取りの頭が線より上へ離れた位置で末尾を見ていて、器の不透明度の遷移が動いていることにする。返す関数で遷移を終える。 */
function stubFade(): () => Promise<void> {
  vi.spyOn(Element.prototype, "scrollTop", "get").mockReturnValue(500)
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function rectOf(
    this: Element,
  ) {
    return new DOMRect(0, this.matches("[data-turn]") ? -500 : 0, 0, 0)
  })
  const { promise, resolve } = Promise.withResolvers<undefined>()
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [{ transitionProperty: "opacity", finished: promise }],
  })
  return async () => {
    await act(async () => {
      resolve(undefined)
      await promise
      await Promise.resolve()
      await Promise.resolve()
    })
  }
}

/** 流れの行・レポートの器・いまの行・声の器に描いた中身。プログレスバーは消えているあいだも今の姿で描くので入れない。 */
function drawn(): readonly string[] {
  return [
    ...document.querySelectorAll(
      '[data-stream-group], [data-reading-report], [aria-label="いまの手順"], [data-voice-slot]',
    ),
  ].map((part) => part.outerHTML)
}

function shownContent(): string | null | undefined {
  return document.querySelector("[data-main-view-content]")?.getAttribute("data-main-view-content")
}

describe("MainView（完了して消えているあいだ）", () => {
  it("閉じるのと締めのセリフと次の一手が同時に届いても、消え終わるまで流れと声の器を替えない", async () => {
    renderMainViewOf(stateAfter([REQUEST, SPEECH]))
    receive(reportEvent({ sessionRemaining: { kind: "remaining", text: "架空の残り" } }))
    const finishFade = stubFade()
    const before = drawn()
    expect(before.join("")).toContain("架空の途中のセリフ")

    receive(CLOSING_SPEECH, FINISHED)

    expect(document.querySelector("[data-paper-leaving]")).not.toBeNull()
    expect(shownContent()).toBe("work")
    expect(drawn()).toEqual(before)

    await finishFade()
    expect(document.querySelector("[data-paper-leaving]")).toBeNull()
    expect(shownContent()).toBe("report")
    expect(document.body.textContent).toContain("架空の締めのセリフ")
    expect(document.body.textContent).toContain("架空の残り")
  })

  it.each<readonly [string, TurnOutcome]>([
    ["失敗で", { kind: "failed", cause: { kind: "execution-error" } }],
    ["中断で", { kind: "interrupted" }],
    ["レポートを出さずに", { kind: "completed" }],
  ])("%s閉じても、消え終わってから替える", async (_ending, outcome) => {
    renderMainViewOf(stateAfter([REQUEST, SPEECH]))
    const finishFade = stubFade()

    receive({ kind: "turn-finished", outcome })
    expect(document.querySelector("[data-paper-leaving]")).not.toBeNull()
    expect(shownContent()).toBe("work")

    await finishFade()
    expect(document.querySelector("[data-paper-leaving]")).toBeNull()
    expect(shownContent()).toBe("report")
  })

  it("狭い画面のいまの行は、バックグラウンドの作業が終わって閉じても、消え終わるまで残る", async () => {
    stubMediaQuery(true, { "(prefers-reduced-motion: reduce)": false })
    renderMainViewOf(stateAfter([REQUEST, SPEECH, BACKGROUND]))
    receive(FINISHED)
    const finishFade = stubFade()
    const before = drawn()
    expect(before.join("")).toContain("架空の待ち")

    receive(NO_BACKGROUND)

    expect(shownContent()).toBe("work")
    expect(drawn()).toEqual(before)

    await finishFade()
    expect(shownContent()).toBe("report")
    expect(drawn().join("")).not.toContain("架空の待ち")
  })
})
