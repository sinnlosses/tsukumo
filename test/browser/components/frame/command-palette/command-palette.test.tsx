import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { CommandPalette } from "../../../../../src/browser/components/frame/command-palette/command-palette.tsx"
import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { RequestedTaskBoard } from "../../../../../src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx"
import { loadTaskBody } from "../../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession } from "../../../session-store.ts"

// ターンの進行中は、起こし直しの要る行（新しいセッション・いまと違うモードの会話）を出さない。

beforeAll(async () => {
  await loadTaskBody()
})

beforeEach(() => {
  putSession({ ...INITIAL_SESSION_STATE, chatMode: false })
  render(<CommandPalette />)
})

afterEach(() => {
  cleanup()
})

function optionNames(): readonly string[] {
  return screen.queryAllByRole("option").map((option) => option.textContent)
}

describe("コマンドパレットのターン進行中の行", () => {
  it("進行中は新しいセッションと雑談の行が無く、進行が終わると開いたままのパレットに戻る", async () => {
    fireEvent.keyDown(document, { key: "k", metaKey: true })
    await screen.findByRole("option", { name: /入力欄へ移る/ })
    expect(optionNames()).toContain("新しいセッションを始める")
    expect(optionNames()).toContain("雑談")

    putSession({
      ...INITIAL_SESSION_STATE,
      chatMode: false,
      turn: { kind: "running", startedAt: 0 },
    })
    await waitFor(() => {
      expect(optionNames()).not.toContain("新しいセッションを始める")
    })
    expect(optionNames()).not.toContain("雑談")
    expect(screen.getByRole("option", { name: /セッションを切り替える/ })).toBeTruthy()

    putSession({ ...INITIAL_SESSION_STATE, chatMode: false })
    await waitFor(() => {
      expect(optionNames()).toContain("新しいセッションを始める")
    })
    expect(optionNames()).toContain("雑談")
  })
})

// パレットから開いた面は、閉じたらパレットを開く前にフォーカスがあった要素へ戻る。

function renderFaces(): HTMLTextAreaElement {
  render(
    <>
      <textarea aria-label="架空の入力欄" />
      <ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />
      <RequestedTaskBoard />
    </>,
    { wrapper: queryClientWrapper() },
  )
  const input = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "架空の入力欄" })
  input.focus()
  return input
}

async function runFromPalette(name: RegExp): Promise<void> {
  fireEvent.keyDown(document, { key: "k", metaKey: true })
  fireEvent.click(await screen.findByRole("option", { name }))
}

describe("パレットから開いた面を閉じたあとのフォーカス", () => {
  it.each([
    ["タスクの一覧モードを開く", /タスクの一覧モードを開く/, "タスク"],
    ["セッションを切り替える", /セッションを切り替える/, "セッションを切り替える"],
  ] as const)(
    "「%s」を Esc で閉じると、パレットを開く前の要素へ戻る",
    async (_label, name, dialog) => {
      const input = renderFaces()

      await runFromPalette(name)
      await waitFor(() => {
        expect(screen.getByRole("dialog", { name: dialog }).hasAttribute("open")).toBe(true)
      })
      fireEvent.keyDown(document, { key: "Escape" })

      await waitFor(() => {
        expect(document.activeElement).toBe(input)
      })
    },
  )

  it("「設定を開く」を Esc で閉じると、パレットを開く前の要素へ戻る", async () => {
    const input = renderFaces()

    await runFromPalette(/設定を開く/)
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "設定" }).hasAttribute("open")).toBe(true)
    })
    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() => {
      expect(document.activeElement).toBe(input)
    })
  })

  it("歯車を押して開いて Esc で閉じると、歯車へ戻る", async () => {
    renderFaces()
    const gear = screen.getByRole("button", { name: "設定" })

    fireEvent.click(gear)
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "設定" }).hasAttribute("open")).toBe(true)
    })
    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() => {
      expect(document.activeElement).toBe(gear)
    })
  })
})
