// サーバへの操作で途切れるセッションの件数を言う文。概況が変われば言い直す。

import {
  interruptionAlertOf,
  sessionCensusOf,
} from "../../../../../shared/session/session-census.ts"
import { useSessionOverview } from "../../../../stores/session-overview.ts"

/** 途切れるセッションが無ければ空。 */
export function useInterruptionAlert(operation: Parameters<typeof interruptionAlertOf>[1]): string {
  return useSessionOverview(({ overviews = [] }) =>
    interruptionAlertOf(sessionCensusOf(overviews.map(({ status }) => status)), operation),
  )
}
