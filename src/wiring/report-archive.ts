// 最終レポートの保存先を、駆動に合わせて切り替える。
// 疑似セッションの作り物のレポートを、利用者の一覧に混ぜない。

import { type TsukumoHomePlace, tsukumoHomePath } from "../server/adapter/tsukumo-home.ts"
import {
  createReportArchiveStore,
  type ReportArchiveStore,
} from "../server/report/adapter/report-archive-file.ts"
import type { SwallowedFailurePlace } from "../shared/diagnostic/swallowed-failure.ts"
import type { WiringDriver } from "./wiring-context.ts"

export function wireReportArchive(
  driver: WiringDriver,
  reportFailure: (place: SwallowedFailurePlace, error: unknown) => void,
): ReportArchiveStore {
  return createReportArchiveStore({
    directory: tsukumoHomePath(archivePlace(driver)),
    reportFailure: (error) => {
      reportFailure({ feature: "report", place: "archive-write" }, error)
    },
  })
}

function archivePlace(driver: WiringDriver): TsukumoHomePlace {
  switch (driver.kind) {
    case "sdk":
      return "reportArchive"
    case "fake":
      return "fakeReportArchive"
    default:
      return driver satisfies never
  }
}
