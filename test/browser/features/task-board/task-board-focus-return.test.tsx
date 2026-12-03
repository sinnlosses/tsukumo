import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { TaskSection } from "../../../../src/browser/components/frame/sidebar/components/task-section.tsx"
import { RequestedTaskBoard } from "../../../../src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx"
import { loadTaskBody } from "../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { useTaskBoardRequest } from "../../../../src/browser/stores/task-board-request.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { fakeTaskItem, knownTaskSummary } from "../../../fixture/session-state.ts"
import { queryClientWrapper } from "../../query-client.tsx"
import { putSession } from "../../session-store.ts"

// タスクのモーダルを閉じたあと、フォーカスがどこへ戻るか。
// 「架空の口」はサイドバーの見出し以外の入口（レポートの頭の札など）の代わりで、押すとそのタスクを選んで開くよう頼む。
// フィクスチャはすべて手で書いた架空の課題。

beforeAll(async () => {
  await loadTaskBody()
})

afterEach(() => {
  cleanup()
  useTaskBoardRequest.setState(useTaskBoardRequest.getInitialState(), true)
})

function Screen(props: { readonly withOpener: boolean }): ReactElement {
  const openTask = useTaskBoardRequest((state) => state.openTask)
  return (
    <>
      <TaskSection />
      {props.withOpener && (
        <button
          type="button"
          onClick={() => {
            openTask("X-001", "")
          }}
        >
          架空の口
        </button>
      )}
      <RequestedTaskBoard />
    </>
  )
}

function renderScreen(): { readonly dropOpener: () => void } {
  putSession({
    ...INITIAL_SESSION_STATE,
    tasks: knownTaskSummary([fakeTaskItem("X-001", { summary: "架空の課題" })]),
  })
  const { rerender } = render(<Screen withOpener />, { wrapper: queryClientWrapper() })
  return {
    dropOpener: () => {
      rerender(<Screen withOpener={false} />)
    },
  }
}

function board(): HTMLElement | null {
  return screen.queryByRole("dialog", { name: "タスク" })
}

function listOpen(): HTMLElement {
  return screen.getByRole("button", { name: "一覧を見る" })
}

function openFrom(opener: HTMLElement): void {
  opener.focus()
  fireEvent.click(opener)
  expect(board()?.hasAttribute("open")).toBe(true)
}

const CLOSES = [
  [
    "Esc",
    () => {
      fireEvent.keyDown(document, { key: "Escape" })
    },
  ],
  [
    "×",
    () => {
      const dialog = board()
      if (dialog === null) {
        throw new Error("タスクのモーダルが無い")
      }
      fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }))
    },
  ],
] as const

describe("タスクのモーダルを閉じたときのフォーカスの戻り先", () => {
  it.each(CLOSES)("%s で閉じると、開いた口へ戻る", async (_how, close) => {
    renderScreen()
    const opener = screen.getByRole("button", { name: "架空の口" })

    openFrom(opener)
    close()

    await waitFor(() => {
      expect(document.activeElement).toBe(opener)
    })
  })

  it("「一覧を見る」から開いて閉じると「一覧を見る」へ戻る", async () => {
    renderScreen()

    openFrom(listOpen())
    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() => {
      expect(document.activeElement).toBe(listOpen())
    })
  })

  it("開いたまま開き直すよう頼まれても、戻り先は最初に開いた口のまま", async () => {
    renderScreen()
    const opener = screen.getByRole("button", { name: "架空の口" })

    openFrom(opener)
    expect(board()?.contains(document.activeElement)).toBe(true)
    act(() => {
      useTaskBoardRequest.getState().openList("")
    })
    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() => {
      expect(document.activeElement).toBe(opener)
    })
  })

  it("開いた口が閉じる前に外れていれば「一覧を見る」へ戻る", async () => {
    const { dropOpener } = renderScreen()

    openFrom(screen.getByRole("button", { name: "架空の口" }))
    dropOpener()
    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() => {
      expect(document.activeElement).toBe(listOpen())
    })
  })

  it("開いた時点でどこにもフォーカスが無ければ「一覧を見る」へ戻る", async () => {
    renderScreen()

    act(() => {
      useTaskBoardRequest.getState().openList("")
    })
    expect(board()?.hasAttribute("open")).toBe(true)
    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() => {
      expect(document.activeElement).toBe(listOpen())
    })
  })
})
