// `ReportReview` の単体テストが共有する、手で書いた架空の下書き・イベントと、新しい事実の帳面を手で動かせる `ReportReview`。

import type { ReportReview } from "../../src/server/report/core/review/report-review-type.ts"
import { createReportReview as createReviewWithNews } from "../../src/server/report/core/review/report-review.ts"
import type { ReportDraft } from "../../src/server/report/core/rules/draft.ts"
import {
  REPORT_REJECTION_MODES,
  type ReportRejectionModes,
} from "../../src/server/report/core/rules/rejection-mode.ts"
import type { ReportSection } from "../../src/shared/report/report-block.ts"
import type { BackgroundTask } from "../../src/shared/session-driver/background-task.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import type { WorkPlanStanding } from "../../src/shared/session/work-plan.ts"
import { mermaid } from "./report-draft-block.ts"
import { reportDraft } from "./report-event.ts"
import { checkedSessionId } from "./session-id.ts"
import { checkedToolUseId } from "./tool-use-id.ts"

/** `report` の差し戻しの固定の文面を見分ける句。 */
export const REJECTION_PHRASE = {
  resend: "同じ引数で再送せず",
  nothingNew: "伝える新しい事実が無いターン",
  unansweredWorkPlan: "差し戻された `work_plan` に、まだ応えていない",
  missingWorkPlanClosing: "閉じ方を導けない",
  finishedButStopped: "workPlanClosing が `stopped` でワークプランに未完了のフェーズが残っている",
  finishedWithNg: "`checks` に `ng` の行がある",
} as const

export const noPlan = (): WorkPlanStanding => ({ kind: "none" })

/** 逃げ道の部品1つの節（中身は架空）。 */
export const sectionsOf = (markdown: string): readonly ReportSection[] => [
  {
    heading: "",
    blocks: [{ kind: "markdown", markdown, fold: "", aside: "" }],
  },
]

export const VALID: ReportDraft = reportDraft({ conclusion: "架空の結論。" })
export const INVALID: ReportDraft = reportDraft({
  conclusion: "架空の結論。",
  sections: [{ heading: "", blocks: [mermaid('pie\n  "a" : 1')] }],
})

export const SESSION_INFO: SessionEvent = {
  kind: "session-info",
  sessionId: checkedSessionId("fictional-session"),
  model: undefined,
  permissionMode: undefined,
  slashCommands: [],
  terminalSlashCommands: [],
  skillNames: [],
  agentNames: [],
}
export const FINISHED: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

/** `report` の呼び出し1回の結果（`isError` なら差し戻し）。 */
export const finished = (toolUseId: string, isError: boolean): SessionEvent => ({
  kind: "tool-finished",
  toolUseId: checkedToolUseId(toolUseId),
  content: isError ? "架空の差し戻し" : "ok",
  isError,
})

/**
 * 新しい事実の帳面は `CallReview` が持つので、ここでは手で動かせる帳面を渡す。
 * `raiseNews` は新しい事実が届いたこと、`setTasks` は生きているバックグラウンドタスクの顔ぶれを表す。
 */
export type TestReview = ReportReview & {
  readonly raiseNews: () => void
  readonly setTasks: (tasks: readonly BackgroundTask[]) => void
}

/** `modes` は条ごとの段。既定は本番の表。 */
export function createReportReview(
  workPlanStanding: () => WorkPlanStanding,
  modes: ReportRejectionModes = REPORT_REJECTION_MODES,
): TestReview {
  let hasNews = true
  let tasks: readonly BackgroundTask[] = []
  const review = createReviewWithNews(
    workPlanStanding,
    {
      hasNews: () => hasNews,
      markDrawn: () => {
        hasNews = false
      },
      backgroundTasks: () => tasks,
    },
    modes,
  )
  return {
    ...review,
    raiseNews: () => {
      hasNews = true
    },
    setTasks: (next) => {
      tasks = next
    },
  }
}
