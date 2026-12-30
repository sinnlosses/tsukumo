import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useTaskIntakeForm } from "../../../../src/browser/features/task-intake/stores/task-intake-form.ts"
import { TaskIntakePanel } from "../../../../src/browser/features/task-intake/task-intake-panel.tsx"
import { useSessionOverview } from "../../../../src/browser/stores/session-overview.ts"
import { useSession } from "../../../../src/browser/stores/session.ts"
import { useTaskIntake } from "../../../../src/browser/stores/task-intake.ts"
import type {
  TaskIntakeProgress,
  TaskIntakeRequest,
  TaskIntakeState,
  TaskIntakeWorkplace,
} from "../../../../src/shared/task-intake/task-intake.ts"
import { checkedSessionSlot } from "../../../fixture/session-slot.ts"
import { checkedTaskIntakeRequestId } from "../../../fixture/task-intake.ts"

const WORKPLACES = [
  {
    home: "/架空/甲",
    homeName: "甲の作業先",
    slots: [checkedSessionSlot(1)],
    publishesToIssue: true,
  },
  {
    home: "/架空/乙",
    homeName: "乙の作業先",
    slots: [checkedSessionSlot(2)],
    publishesToIssue: false,
  },
] satisfies readonly TaskIntakeWorkplace[]

function request(progress: TaskIntakeProgress): TaskIntakeRequest {
  return {
    id: checkedTaskIntakeRequestId("架空-1"),
    text: "架空の依頼の文",
    workplace: { home: "/架空/乙", homeName: "乙の作業先" },
    progress,
  }
}

function intake(overrides: Partial<TaskIntakeState> = {}): TaskIntakeState {
  return { startedAt: 1, workplaces: WORKPLACES, requests: [], ...overrides }
}

/** 番号 `slot` の会話を描いている画面に欄を出して開く。`reply` は送った手続きの結果。 */
function renderPanel(
  state: TaskIntakeState,
  options: {
    readonly slot?: number
    readonly reply?: () => Promise<unknown>
    readonly closed?: boolean
  } = {},
) {
  const sent: { readonly procedure: string; readonly input: unknown }[] = []
  const reply = options.reply ?? (() => Promise.resolve(undefined))
  act(() => {
    useSession.getState().attachSocket({
      selectSlot: () => {},
      commandLink: {
        call: (path, input) => {
          sent.push({ procedure: path.join("."), input })
          return reply()
        },
      },
    })
    useSessionOverview.getState().showSlot(checkedSessionSlot(options.slot ?? 1))
    useTaskIntake.getState().receive(state)
  })
  const { unmount } = render(<TaskIntakePanel />)
  if (options.closed !== true) {
    fireEvent.click(toggle())
  }
  return { sent, unmount }
}

const toggle = (): HTMLElement => screen.getByRole("button", { name: /^受付(?!へ)/ })

const field = (): HTMLTextAreaElement =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "受付の依頼" })

const type = (text: string): void => {
  fireEvent.change(field(), { target: { value: text } })
}

const sendButton = (): HTMLElement => screen.getByRole("button", { name: "受付へ" })

const click = async (element: HTMLElement): Promise<void> => {
  await act(async () => {
    fireEvent.click(element)
  })
}

describe("TaskIntakePanel の開閉", () => {
  it("閉じているときは入力を出さず、押すと開く", () => {
    renderPanel(intake(), { closed: true })

    expect(toggle().getAttribute("aria-expanded")).toBe("false")
    expect(screen.queryByRole("textbox")).toBeNull()

    fireEvent.click(toggle())

    expect(toggle().getAttribute("aria-expanded")).toBe("true")
    expect(field()).toBeTruthy()
  })

  it("書きかけの文は、閉じて開き直しても、欄を描き直しても残る", () => {
    const { unmount } = renderPanel(intake())
    type("書きかけの架空の文")

    fireEvent.click(toggle())
    fireEvent.click(toggle())
    expect(field().value).toBe("書きかけの架空の文")

    unmount()
    render(<TaskIntakePanel />)
    fireEvent.click(toggle())
    expect(field().value).toBe("書きかけの架空の文")
  })

  it("閉じていても、処理中と失敗の件数が分かる", () => {
    renderPanel(
      intake({
        requests: [
          request({ kind: "working" }),
          {
            ...request({ kind: "failed", reason: "refused" }),
            id: checkedTaskIntakeRequestId("架空-2"),
          },
        ],
      }),
      { closed: true },
    )

    expect(toggle().textContent).toContain("処理中 1")
    expect(screen.getByRole("img", { name: "失敗" }).parentElement?.textContent).toBe("1")
  })
})

describe("TaskIntakePanel の送信", () => {
  it("選択中のセッションの作業先へ送り、受理されたら欄を空にする", async () => {
    const { sent } = renderPanel(intake(), { slot: 2 })

    type("架空の依頼")
    await click(sendButton())

    expect(sent).toEqual([
      {
        procedure: "taskIntake.submit",
        input: {
          text: "架空の依頼",
          workplace: { home: "/架空/乙" },
          voiceSlot: checkedSessionSlot(2),
        },
      },
    ])
    expect(field().value).toBe("")
  })

  it("受理されたら、選んだ作業先を忘れて、選択中のセッションの作業先へ戻る", async () => {
    const { sent } = renderPanel(intake(), { slot: 2 })
    act(() => {
      useTaskIntakeForm.getState().choose({ home: "/架空/甲" })
    })

    type("架空の依頼")
    await click(sendButton())
    type("次の架空の依頼")
    await click(sendButton())

    expect(sent).toMatchObject([
      { input: { workplace: { home: "/架空/甲" } } },
      { input: { workplace: { home: "/架空/乙" } } },
    ])
  })

  it("受理されなければ、文を欄に残す", async () => {
    renderPanel(intake(), { reply: () => Promise.reject(new Error("架空の失敗")) })

    type("架空の依頼")
    await click(sendButton())

    expect(field().value).toBe("架空の依頼")
  })

  it("⌘⏎ で送り、IME の変換中は送らない", async () => {
    const { sent } = renderPanel(intake())
    type("架空の依頼")

    await act(async () => {
      fireEvent.keyDown(field(), { key: "Enter", metaKey: true, keyCode: 229 })
    })
    expect(sent).toEqual([])

    await act(async () => {
      fireEvent.keyDown(field(), { key: "Enter", metaKey: true })
    })
    expect(sent).toHaveLength(1)
  })

  it("空白だけの文と、4000字を超える文は送れない。超えたら字数を出す", () => {
    renderPanel(intake())

    type("  ")
    expect(sendButton().getAttribute("aria-disabled")).toBe("true")

    type("あ".repeat(4001))
    expect(sendButton().getAttribute("aria-disabled")).toBe("true")
    expect(screen.getByText("4000字まで（今 4001字）")).toBeTruthy()
  })

  it("登録先が Issue に掲載するときは、ボタンの title で予告する", () => {
    renderPanel(intake(), { slot: 1 })

    expect(sendButton().title).toBe("題と要約が GitHub の Issue に掲載される")
  })

  it("選択中のセッションに作業先が無ければ、未選択にして送れない", () => {
    renderPanel(intake(), { slot: 3 })

    type("架空の依頼")

    expect(screen.getByRole("combobox", { name: "作業先" }).textContent).toContain("選択する")
    expect(sendButton().getAttribute("aria-disabled")).toBe("true")
  })

  it("候補が0件なら、欄を出さずに理由を出す", () => {
    renderPanel(intake({ workplaces: [] }))

    expect(screen.queryByRole("textbox")).toBeNull()
    expect(
      screen.getByText("タスクの保存先（Beads）を持つ作業先が無いので、受付を使えない"),
    ).toBeTruthy()
  })
})

describe("TaskIntakePanel の行", () => {
  it("処理中の行は、依頼の文と作業先を出し、操作を持たない", () => {
    renderPanel(intake({ requests: [request({ kind: "working" })] }))

    expect(screen.getByRole("listitem").textContent).toContain("「架空の依頼の文」")
    expect(screen.getByRole("listitem").textContent).toContain("乙の作業先 のドラフトにしている…")
    expect(screen.queryByRole("button", { name: "もう一度" })).toBeNull()
  })

  it("失敗の行は理由を出し、もう一度を送れる", async () => {
    const { sent } = renderPanel(
      intake({ requests: [request({ kind: "failed", reason: "workflow-missing" })] }),
    )

    expect(screen.getByRole("listitem").textContent).toContain(
      "ドラフトにできなかった（tw が見つからない）",
    )
    await click(screen.getByRole("button", { name: "もう一度" }))

    expect(sent).toEqual([{ procedure: "taskIntake.retry", input: { id: "架空-1" } }])
  })

  it("欄へ戻すと、文と作業先が欄に入り、行を破棄する", async () => {
    const { sent } = renderPanel(
      intake({ requests: [request({ kind: "failed", reason: "refused" })] }),
    )

    await click(screen.getByRole("button", { name: "欄へ戻す" }))

    expect(field().value).toBe("架空の依頼の文")
    expect(screen.getByRole("combobox", { name: "作業先" }).textContent).toContain("乙の作業先")
    expect(sent).toEqual([{ procedure: "taskIntake.discard", input: { id: "架空-1" } }])
  })

  it("欄に別の文があるあいだは、欄へ戻せない", async () => {
    const { sent } = renderPanel(
      intake({ requests: [request({ kind: "failed", reason: "timed-out" })] }),
    )

    type("入力中の文")
    const back = screen.getByRole("button", { name: "欄へ戻す" })
    await click(back)

    expect(back.getAttribute("aria-disabled")).toBe("true")
    expect(back.title).toBe("入力中の文を送信するか削除すると戻せる")
    expect(field().value).toBe("入力中の文")
    expect(sent).toEqual([])
  })

  it("サーバの停止で失われた依頼は、欄へ戻すだけを置き、戻すと行が消える", async () => {
    const { sent } = renderPanel(intake({ requests: [request({ kind: "working" })] }))
    act(() => {
      useTaskIntake.getState().receive(intake({ startedAt: 2 }))
    })

    expect(screen.getByRole("listitem").textContent).toContain(
      "ドラフトにできなかった（サーバが停止した）",
    )
    expect(screen.queryByRole("button", { name: "もう一度" })).toBeNull()
    await click(screen.getByRole("button", { name: "欄へ戻す" }))

    expect(field().value).toBe("架空の依頼の文")
    expect(screen.queryByRole("listitem")).toBeNull()
    expect(sent).toEqual([])
  })
})
