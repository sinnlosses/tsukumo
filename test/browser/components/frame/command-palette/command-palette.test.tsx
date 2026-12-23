import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { CommandPalette } from "../../../../../src/browser/components/frame/command-palette/command-palette.tsx"
import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { RequestedTaskBoard } from "../../../../../src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx"
import { loadTaskBody } from "../../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { acquireOverlay } from "../../../../../src/browser/lib/open-overlay.ts"
import { useSession } from "../../../../../src/browser/stores/session.ts"
import type { StampedPendingAsk } from "../../../../../src/shared/session-driver/pending-ask.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../src/shared/session/session-state.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { queryClientWrapper } from "../../../query-client.tsx"
import { putSession, type SentCommand } from "../../../session-store.ts"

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

// ⌘. は、中断を送れるあいだだけ確かめずに中断を送る。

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

const RUNNING = { kind: "running", startedAt: 0 } as const

function pressInterrupt(overrides: Partial<SessionState>): {
  readonly sent: readonly SentCommand[]
  readonly press: () => boolean
} {
  const sent: SentCommand[] = []
  putSession({ ...INITIAL_SESSION_STATE, ...overrides }, (command) => sent.push(command))
  return {
    sent,
    press: () => fireEvent.keyDown(document, { key: ".", metaKey: true }),
  }
}

describe("⌘. の中断", () => {
  it.each([
    ["仕事", false],
    ["雑談", true],
  ] as const)("%sのターンが進行中なら送る", (_label, chatMode) => {
    const { sent, press } = pressInterrupt({ chatMode, turn: RUNNING })

    press()

    expect(sent).toEqual([{ procedure: "session.interrupt" }])
  })

  it.each([
    ["ターンが無い", {}],
    ["質問の答え待ち", { turn: RUNNING, pending: [QUESTION_PENDING] }],
  ] as const)("%sあいだは何も起きない", (_label, overrides) => {
    const { sent, press } = pressInterrupt(overrides)

    const notPrevented = press()

    expect(sent).toEqual([])
    expect(notPrevented).toBe(true)
  })

  it("サーバと切れているあいだは送らない", () => {
    const { sent, press } = pressInterrupt({ turn: RUNNING })
    act(() => {
      useSession.getState().setConnection("closed")
    })

    press()

    expect(sent).toEqual([])
  })

  it("重なる面が開いているあいだは送らない", () => {
    const { sent, press } = pressInterrupt({ turn: RUNNING })
    const release = acquireOverlay()

    press()
    release()

    expect(sent).toEqual([])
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
