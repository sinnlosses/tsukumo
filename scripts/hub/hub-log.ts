// ハブのログのディレクトリを用意し、期限を過ぎたものを消す。

import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { tsukumoHomePath } from "../../src/server/adapter/tsukumo-home.ts"
import { expiredHubLogDirs, hubLogDirName } from "./hub-launch.ts"

/** ログには伏せても子の出力が入るので、利用者だけが読める権限にする。 */
const HUB_LOG_DIR_MODE = 0o700

/** 名前の日時から期限を過ぎたハブのログ（旧名の置き場の分も）を消し、今回のディレクトリを作ってパスを返す。 */
export function prepareHubLogDir(): string {
  const root = tsukumoHomePath("hubLog")
  const now = Temporal.Now.plainDateTimeISO()
  mkdirSync(root, { recursive: true, mode: HUB_LOG_DIR_MODE })
  sweepExpiredLogDirs(root, now)
  sweepExpiredLogDirs(tsukumoHomePath("legacyGridLog"), now)
  const dir = join(root, hubLogDirName(now, process.pid))
  mkdirSync(dir, { mode: HUB_LOG_DIR_MODE })
  return dir
}

/** `root` が無ければ何もしない。 */
function sweepExpiredLogDirs(root: string, now: Temporal.PlainDateTime): void {
  if (!existsSync(root)) {
    return
  }
  for (const name of expiredHubLogDirs(readdirSync(root), now)) {
    rmSync(join(root, name), { recursive: true, force: true })
  }
}
