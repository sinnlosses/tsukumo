import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Composer } from "../../../../../../../src/browser/components/page/conversation/components/dispatch/composer.tsx"
import { startNewSession } from "../../../../../../../src/browser/stores/new-session-return.ts"
import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"
import { INITIAL_SESSION_STATE } from "../../../../../../../src/shared/session/session-state.ts"
import { checkedSessionId } from "../../../../../../fixture/session-id.ts"
import { requestRecord } from "../../../../../../fixture/session-record.ts"
import { createTestQueryClient } from "../../../../../query-client.tsx"
import {
  putSession,
  putState,
  sentTo,
  stateWith,
  type SentCommand,
} from "../../../../../session-store.ts"

const PERMISSION_PENDING = {
  kind: "permission",
  id: "ask-1",
  toolName: "Bash",
  input: {},
  askedAt: 0,
} satisfies StampedPendingAsk

const SKIPPED_NOTICE = /プロジェクトの設定.*を読まずに起動しました/

afterEach(() => {
  cleanup()
})

function renderComposer(
  projectSettingsSkipped: boolean,
  pending: readonly StampedPendingAsk[] = [],
): void {
  putSession({ ...INITIAL_SESSION_STATE, projectSettingsSkipped, pending })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Composer />
    </QueryClientProvider>,
  )
}

describe("プロジェクトの設定を読まなかった知らせの帯", () => {
  it("読まなかった設定と、読み込ませるための手順を出す", () => {
    renderComposer(true)

    const notice = screen.getByText(SKIPPED_NOTICE).textContent

    expect(notice).toContain(".claude/ の settings.json・settings.local.json のフックと許可の規則")
    expect(notice).toContain("CLAUDE.md、スキル・サブエージェント・コマンド")
    expect(notice).toContain("claude を起動して信頼すると答えてから「新規」で始め直して")
  })

  it("信頼しているフォルダで起きた代では出さない", () => {
    renderComposer(false)

    expect(screen.queryByText(SKIPPED_NOTICE)).toBeNull()
  })

  it("お伺いがあるあいだは、お伺いの帯に譲る", () => {
    renderComposer(true, [PERMISSION_PENDING])

    expect(screen.queryByText(SKIPPED_NOTICE)).toBeNull()
    expect(screen.getByRole("button", { name: "選択肢へ" })).toBeDefined()
  })
})

describe("戻る帯", () => {
  it("口を押すと、前のセッションへ切り替える", () => {
    const sent: SentCommand[] = []
    renderPrevious(sent)
    fireEvent.click(screen.getByRole("button", { name: "新しいセッションを始める" }))
    arriveNewSession()

    fireEvent.click(screen.getByRole("button", { name: "前のセッションへ戻る" }))

    expect(sentTo(sent, "session.switchSession")).toEqual([
      { procedure: "session.switchSession", sessionId: PREVIOUS_ID },
    ])
    expect(screen.queryByRole("button", { name: "前のセッションへ戻る" })).toBeNull()
  })

  it("「＋ 新規」から始めたときだけ、フォーカスを帯の口へ移す", () => {
    renderPrevious([])
    fireEvent.click(screen.getByRole("button", { name: "新しいセッションを始める" }))
    arriveNewSession()

    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "前のセッションへ戻る" }),
    )
  })

  it("ほかの入口から始めたときは、フォーカスを動かさない", () => {
    renderPrevious([])
    const opener = screen.getByRole("button", { name: "新しいセッションを始める" })
    opener.focus()
    act(() => {
      startNewSession({ focusBand: false })
    })
    arriveNewSession()

    expect(screen.getByRole("button", { name: "前のセッションへ戻る" })).toBeDefined()
    expect(document.activeElement).toBe(opener)
  })
})

const PREVIOUS_ID = checkedSessionId("previous")

function renderPrevious(sent: SentCommand[]): void {
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      session: { kind: "identified", sessionId: PREVIOUS_ID },
      records: [requestRecord()],
    },
    (command) => {
      sent.push(command)
    },
  )
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Composer />
    </QueryClientProvider>,
  )
}

function arriveNewSession(): void {
  act(() => {
    putState(stateWith({}))
  })
}
