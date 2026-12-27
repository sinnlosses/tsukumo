// サーバへの操作で途切れるセッションと受付の依頼の件数を言う文。件数が変われば言い直す。

import {
  interruptionAlertOf,
  sessionCensusOf,
} from "../../../../../shared/session/session-census.ts"
import { workingTaskIntakeCountOf } from "../../../../../shared/task-intake/task-intake.ts"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { useTaskIntake } from "../../../../stores/task-intake.ts"

/** 途切れるものが無ければ空。 */
export function useInterruptionAlert(operation: Parameters<typeof interruptionAlertOf>[1]): string {
  const intakeCount = useTaskIntake(({ intake }) =>
    workingTaskIntakeCountOf(intake?.requests ?? []),
  )
  return useSessionOverview(({ overviews = [] }) =>
    interruptionAlertOf(
      sessionCensusOf(
        overviews.map(({ status }) => status),
        intakeCount,
      ),
      operation,
    ),
  )
}
