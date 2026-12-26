import { describe, expect, it } from "vitest"

import {
  hasOtherSession,
  previousSessionOf,
  welcomeCardsOf,
  welcomeHeadOf,
  type ResumeSource,
} from "../../../../../../src/browser/components/page/conversation/domain/welcome-entry-list.ts"
import type { RecommendationCard } from "../../../../../../src/shared/recommendation/recommendation-card.ts"
import type {
  TaskSummaryItem,
  TaskSummaryResult,
} from "../../../../../../src/shared/repository/task-summary.ts"
import type { SessionChoice } from "../../../../../../src/shared/session/session-choice.ts"
import { checkedSessionId } from "../../../../../fixture/session-id.ts"
import { knownTaskSummary, taskStatusOfWord } from "../../../../../fixture/session-state.ts"

function choice(sessionId: string, heading?: string, inCurrentWorktree = true): SessionChoice {
  return {
    markNumber: 1,
    sessionId: checkedSessionId(sessionId),
    lastModified: 0,
    startedAt: 0,
    heading,
    worktree: "fictional-tree",
    inCurrentWorktree,
  }
}

function task(id: string, status: string, waitingFor: readonly string[]): TaskSummaryItem {
  return {
    id,
    summary: `架空の${id}`,
    status: taskStatusOfWord(status),
    dependencies: waitingFor,
    waitingFor,
    labels: [],
    difficulty: undefined,
    loopable: undefined,
    importance: "normal",
    urgency: "normal",
    body: "",
    location: { kind: "none" },
    createdAtEpochMilliseconds: 0,
  }
}

function known(items: readonly TaskSummaryItem[]): TaskSummaryResult {
  return knownTaskSummary(items)
}

function taskCard(taskId: string, reason: string): RecommendationCard {
  return { kind: "task", taskId, reason }
}

const NO_TASKS = known([])
const READY_TASKS = known([
  task("X-1", "todo", []),
  task("X-2", "todo", []),
  task("X-3", "todo", []),
  task("X-4", "todo", []),
])

function resumeOf(session: SessionChoice, remaining: string): ResumeSource {
  return { kind: "available", session, remaining }
}

const NO_RESUME: ResumeSource = { kind: "none" }

describe("前回のセッション", () => {
  it("いまのセッションを除いた行の先頭を選ぶ", () => {
    expect(previousSessionOf([choice("prev", "前"), choice("older", "古")])?.sessionId).toBe("prev")
  })

  it("行が無ければ無い", () => {
    expect(previousSessionOf([])).toBeUndefined()
  })

  it("別の作業ツリーの行は、より新しくても選ばない", () => {
    const sessions = [choice("other", "別", false), choice("prev", "前")]
    expect(previousSessionOf(sessions)?.sessionId).toBe("prev")
  })

  it("別の作業ツリーの行しか無ければ無い", () => {
    expect(previousSessionOf([choice("other", "別", false)])).toBeUndefined()
  })
})

describe("切り替え画面で選べる行", () => {
  it("別の作業ツリーの行しか無くても、行があれば有る", () => {
    expect(hasOtherSession([choice("other", "別", false)])).toBe(true)
  })

  it("行が無ければ無い", () => {
    expect(hasOtherSession([])).toBe(false)
  })
})

describe("おすすめのカード", () => {
  it("タスクをおすすめの順に3枚並べ、届いた理由を同じタスクの札に当てる", () => {
    const cards = welcomeCardsOf(
      [taskCard("X-3", "理由3"), taskCard("X-1", "理由1")],
      NO_RESUME,
      READY_TASKS,
    )
    expect(cards.map((card) => [card.id, card.reason, card.request])).toEqual([
      ["X-4", "", "タスク X-4 を進めて。"],
      ["X-3", "理由3", "タスク X-3 を進めて。"],
      ["X-2", "", "タスク X-2 を進めて。"],
    ])
  })

  it("起動スキルが設定されていれば、タスクの札の依頼はそのスキルの呼び出し", () => {
    const cards = welcomeCardsOf([], NO_RESUME, READY_TASKS, "tsukumo-workflow:next-task")
    expect(cards[0]?.request).toBe("/tsukumo-workflow:next-task X-4")
  })

  it("前回の続きの札は ID の席が見出しで、題は前回の残り、依頼の文は命令形の1行に前回の残りを添える", () => {
    const cards = welcomeCardsOf(
      [{ kind: "resume", reason: "つながり" }],
      resumeOf(choice("prev", "架空の題"), "架空の検証"),
      NO_TASKS,
    )
    expect(cards).toEqual([
      {
        kind: "resume",
        key: "resume",
        id: "架空の題",
        title: "架空の検証",
        reason: "つながり",
        request: "前回の続きを進めて。\n前回の残り: 架空の検証",
      },
    ])
  })

  it("見出しが無ければ前回の続きの ID は「（題なし）」", () => {
    const cards = welcomeCardsOf([], resumeOf(choice("prev", undefined), "架空の残り"), NO_TASKS)
    expect(cards[0]?.id).toBe("（題なし）")
  })

  it("前回の残りがあれば前回の続きが先頭で、タスクは残りの2枚", () => {
    const recommendation: readonly RecommendationCard[] = [
      { kind: "resume", reason: "つながり" },
      taskCard("X-4", "理由4"),
    ]
    const cards = welcomeCardsOf(
      recommendation,
      resumeOf(choice("prev", "題"), "架空の残り"),
      READY_TASKS,
    )
    expect(cards.map((card) => [card.id, card.reason])).toEqual([
      ["題", "つながり"],
      ["X-4", "理由4"],
      ["X-3", ""],
    ])
  })

  it("画面が前回の残りを持たないときは、前回の続きの理由が届いていても札を出さない", () => {
    const recommendation: readonly RecommendationCard[] = [
      { kind: "resume", reason: "つながり" },
      taskCard("X-2", "理由2"),
    ]
    const cards = welcomeCardsOf(recommendation, NO_RESUME, READY_TASKS)
    expect(cards.map((card) => [card.id, card.reason])).toEqual([
      ["X-4", ""],
      ["X-3", ""],
      ["X-2", "理由2"],
    ])
  })

  it("理由が1つも届いていないあいだも同じ並びで、理由は空", () => {
    const cards = welcomeCardsOf([], resumeOf(choice("prev", "題"), "架空の残り"), READY_TASKS)
    expect(cards.map((card) => [card.id, card.reason])).toEqual([
      ["題", ""],
      ["X-4", ""],
      ["X-3", ""],
    ])
  })

  it("依存で止まるもの・済んだものは札にならない", () => {
    const cards = welcomeCardsOf(
      [],
      NO_RESUME,
      known([
        task("X-1", "done", []),
        task("X-2", "todo", ["X-3"]),
        task("X-3", "todo", []),
        task("X-4", "todo", []),
      ]),
    )
    expect(cards.map((card) => card.request)).toEqual([
      "タスク X-3 を進めて。",
      "タスク X-4 を進めて。",
    ])
  })

  it("タスクが読めないときも空の帳面のときも、札は無い", () => {
    expect(welcomeCardsOf([], NO_RESUME, { kind: "unknown" })).toEqual([])
    expect(welcomeCardsOf([], NO_RESUME, { kind: "no-beads" })).toEqual([])
    expect(welcomeCardsOf([taskCard("X-1", "理由")], NO_RESUME, NO_TASKS)).toEqual([])
  })
})

describe("迎えの挨拶が名指す先頭の札", () => {
  it("先頭がタスクならその ID", () => {
    const cards = welcomeCardsOf([taskCard("X-2", "理由")], NO_RESUME, READY_TASKS)

    expect(welcomeHeadOf(cards)).toEqual({ kind: "card", name: "X-4" })
  })

  it("先頭が前回の続きなら見出しではなく「前回の続き」", () => {
    const cards = welcomeCardsOf(
      [{ kind: "resume", reason: "つながり" }],
      resumeOf(choice("prev", "架空の題"), "架空の検証"),
      READY_TASKS,
    )

    expect(welcomeHeadOf(cards)).toEqual({ kind: "card", name: "前回の続き" })
  })

  it("札が無ければ名指さない", () => {
    expect(welcomeHeadOf([])).toEqual({ kind: "none" })
  })
})
