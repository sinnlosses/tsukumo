// 終了のハンドラの登録と、知らせてタブを開くところ。
// 並べ方（登録してから開く）は `openViewAfterRegisteringExit` が約束する。

import process from "node:process"

import { todayLocalDateKey } from "../server/adapter/local-time.ts"
import type { Config } from "../server/core/config.ts"
import type { Host } from "../server/host/core/host.ts"
import { pruneInputLedgerFiles } from "../server/session-driver/adapter/input-ledger-file.ts"
import { createHost } from "./host.ts"
import type { InstancePlace } from "./instance-place.ts"
import { beginShutdownOnSignal, type ServerShutdown } from "./server-shutdown.ts"
import type { StartupAssembly } from "./startup-assembly.ts"
import { openViewAfterRegisteringExit } from "./startup-order.ts"
import type { ServedView } from "./view-delivery.ts"

/**
 * 終了のハンドラを登録してから所在を出し、`opensView` ならタブを開く。
 * 古い日付のファイルは、ここで1回だけ消す。
 */
export async function registerExitAndOpenView(options: {
  readonly config: Config
  readonly startup: StartupAssembly
  readonly shutdown: ServerShutdown
  readonly headSha: Promise<string | undefined>
  readonly place: InstancePlace
  /** 前のサーバが自分の所在を消し終わるのを待つ。先に書くと、前のサーバが新しい所在を消す。 */
  readonly placeVacated: Promise<void>
  readonly view: ServedView
  readonly opensView: boolean
}): Promise<void> {
  const { config, startup, shutdown, place, view } = options
  const clock = startup.context.now

  await openViewAfterRegisteringExit({
    registerExit: () => {
      beginShutdownOnSignal(shutdown, startup.reportFailure)
    },
    openView: async () => {
      setImmediate(() => {
        startup.usageLogs.pruneExpired(todayLocalDateKey(clock))
        pruneInputLedgerFiles(clock())
        startup.pruneExpiredChatImages()
      })
      await options.placeVacated
      place.publish(view, await options.headSha)
      if (options.opensView) {
        const close = await openLayoutView(createHost(config), view.url)
        if (close !== undefined && startup.context.driver.kind === "fake") {
          shutdown.closeViewAtEnd(close)
        }
      }
    },
  })
}

/** レイアウトページのビューを開き、閉じる手段を返す。失敗しても起動は続ける。 */
async function openLayoutView(
  host: Host,
  url: string,
): Promise<(() => Promise<unknown>) | undefined> {
  const result = await host.showView(url)
  if (result.kind === "failed") {
    process.stderr.write(`tsukumo: ビューのタブを開けなかった: ${result.reason}\n`)
    return undefined
  }
  return result.close
}
