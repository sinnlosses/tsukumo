import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { NowLine } from "../../../../../../../src/browser/components/page/conversation/components/main-view/now-line.tsx"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../../../../src/shared/session/session-fold.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { checkedTaskId } from "../../../../../../fixture/task-id.ts"
import { checkedToolUseId } from "../../../../../../fixture/tool-use-id.ts"
import { putSession } from "../../../../../session-store.ts"

afterEach(() => {
  cleanup()
})

const REQUEST = requestEvent()

const RUNNING_TOOL: SessionEvent = {
  kind: "tool-started",
  toolUseId: checkedToolUseId("toolu_1"),
  name: "Bash",
  input: { command: "架空のコマンド" },
  parentToolUseId: undefined,
}

const BACKGROUND: SessionEvent = {
  kind: "background-tasks-changed",
  tasks: [{ taskId: checkedTaskId("fake-bg-1"), kind: "shell", description: "架空の待ち" }],
}

function stateAfter(events: readonly SessionEvent[]): SessionState {
  return events.reduce(
    (state, event, index) => applySessionEvent(state, event, index),
    INITIAL_SESSION_STATE,
  )
}

/** いまの行の各行の字。行が無ければ空。 */
function shownRows(): readonly string[] {
  const line = screen.queryByRole("region", { name: "いまの手順" })
  return [...(line?.querySelectorAll("p") ?? [])].map((row) => row.textContent)
}

describe("NowLine", () => {
  it("走っている手順だけなら、その手順の1行だけを出す", () => {
    putSession(stateAfter([REQUEST, RUNNING_TOOL]))
    render(<NowLine />)

    const rows = shownRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatch(/^Bash\s+架空のコマンド/u)
  })

  it("走っている手順とバックグラウンドタスクがあれば、2行目に「バックグラウンドで」と要約を添える", () => {
    putSession(stateAfter([REQUEST, BACKGROUND, RUNNING_TOOL]))
    render(<NowLine />)

    const rows = shownRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatch(/^Bash\s+架空のコマンド/u)
    expect(rows[1]).toBe("バックグラウンドで 架空の待ち")
  })

  it("バックグラウンドタスクだけなら、1行目がそれを言い、2行目は出さない", () => {
    putSession(stateAfter([REQUEST, BACKGROUND]))
    render(<NowLine />)

    expect(shownRows()).toEqual(["バックグラウンドで 架空の待ち"])
  })

  it("答え待ちのあいだは出さない", () => {
    putSession({
      ...stateAfter([REQUEST, BACKGROUND, RUNNING_TOOL]),
      pending: [{ kind: "permission", id: "ask-1", toolName: "Read", input: {}, askedAt: 0 }],
    })
    render(<NowLine />)

    expect(screen.queryByRole("region", { name: "いまの手順" })).toBeNull()
  })

  it("API の再試行中は1行目に何回目かを出す", () => {
    putSession(
      stateAfter([
        REQUEST,
        BACKGROUND,
        RUNNING_TOOL,
        {
          kind: "api-retry",
          retry: {
            attempt: 2,
            maxRetries: 10,
            retryDelayMs: 3000,
            errorStatus: 529,
            error: "overloaded",
          },
        },
      ]),
    )
    render(<NowLine />)

    const rows = shownRows()
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatch(/再試行中 2\/10/u)
    expect(rows[1]).not.toMatch(/再試行中/u)
  })
})
