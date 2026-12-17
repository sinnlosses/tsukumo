// レポートの終わり方（`task.outcome`）を、部品の外から内容部品へ渡す。タスクに紐付かないレポートは `none`。

import { createContext } from "react"

import type { ReportTaskOutcome } from "../../../../shared/report/report-task.ts"

export const ReportOutcomeContext = createContext<ReportTaskOutcome | "none">("none")
