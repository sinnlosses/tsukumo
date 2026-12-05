// 最終レポートの書き出しの配線。保存先は `~/Downloads/`、開く・表示するは `open`。
// 疑似セッションはホームの下に書き、何も起こさない。

import { join } from "node:path"

import { localPlainDateTimeAt } from "../server/adapter/local-time.ts"
import { tsukumoHomePath, userHomeDir } from "../server/adapter/tsukumo-home.ts"
import { openExportedFile } from "../server/host/adapter/browser-host.ts"
import {
  createReportExportFolder,
  type LaunchExportedFile,
} from "../server/report/adapter/report-export-file.ts"
import type { ReportExportCommandPorts } from "../server/report/core/export/report-export-command.ts"
import type { ReportImageShelf } from "../server/report/core/image/report-image-shelf.ts"
import type { SessionState } from "../shared/session/session-state.ts"
import type { WiringContext, WiringDriver } from "./wiring-context.ts"

const DOWNLOADS_DIRECTORY_NAME = "Downloads"

export function wireReportExport(
  context: Pick<WiringContext, "driver" | "now">,
  options: {
    readonly state: () => SessionState
    readonly reportImageShelf: ReportImageShelf
  },
): ReportExportCommandPorts {
  return {
    state: options.state,
    findImage: (toolUseId, path) => options.reportImageShelf.find(toolUseId, path),
    now: context.now,
    localTimeAt: localPlainDateTimeAt,
    folder: createReportExportFolder(exportDestination(context.driver)),
  }
}

function exportDestination(driver: WiringDriver): {
  readonly directory: string
  readonly launch: LaunchExportedFile
} {
  switch (driver.kind) {
    case "sdk":
      return {
        directory: join(userHomeDir(), DOWNLOADS_DIRECTORY_NAME),
        launch: openExportedFile,
      }
    case "fake":
      return {
        directory: tsukumoHomePath("fakeReportExport"),
        launch: () => Promise.resolve(false),
      }
    default:
      return driver satisfies never
  }
}
