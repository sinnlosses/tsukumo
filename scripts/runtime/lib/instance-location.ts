// 動いている tsukumo を、所在のファイルから見つける、という概念1つを持つ。
// 所在のファイルを書かない古いプロセスのために、ポートの走査を併用する。

import { readdirSync } from "node:fs"
import { join } from "node:path"

import { tsukumoHomeDir, tsukumoHomePath } from "../../../src/server/adapter/tsukumo-home.ts"
import { readServingInstanceLocations } from "../../shared/live-instance-location.ts"
import { findListener, type Listener } from "../../shared/port-listener.ts"

/** 動いている tsukumo。所在を書かない古いプロセスは `cwd`・`startHead` が無い。 */
export type RunningTsukumo = Listener & {
  readonly cwd?: string
  readonly startHead?: string
}

const SHORT_HEAD_LENGTH = 7

/** 起動時の HEAD と今の HEAD を比べた表示。どちらかが読めなければ「不明」。 */
export function describeFreshness(startHead: string, currentHead: string): string {
  if (currentHead === "") {
    return "不明"
  }
  return currentHead === startHead
    ? "最新"
    : `古い（起動 ${startHead.slice(0, SHORT_HEAD_LENGTH)} → 今 ${currentHead.slice(0, SHORT_HEAD_LENGTH)}）`
}

/**
 * 動いている tsukumo。`home` とその下の開発用のホームの所在のファイルに書かれたポートで、書いた pid が実際に待ち受けているものに、
 * 所在を書かない古いプロセスのために `scanPorts` を走査して見つかった、所在に同じ pid が無いものを足す。
 * pid が別のプロセスに再利用された古いファイルは、待ち受けている pid が合わないので採らない。
 */
export function findRunningTsukumo(
  scanPorts: readonly number[],
  home = tsukumoHomeDir(),
): readonly RunningTsukumo[] {
  const scanned = scanPorts.flatMap((port) => findListener(port) ?? [])
  const confirmed = [home, ...devHomesUnder(home)]
    .flatMap((each) =>
      readServingInstanceLocations(
        tsukumoHomePath("instanceLocation", each),
        (port) => scanned.find((found) => found.port === port) ?? findListener(port),
      ),
    )
    .map((location): RunningTsukumo => ({
      port: location.port,
      pid: location.pid,
      command: location.cwd,
      cwd: location.cwd,
      startHead: location.head,
    }))
  const confirmedPids = new Set(confirmed.map((found) => found.pid))
  const unlocated = scanned
    .filter((found) => !confirmedPids.has(found.pid))
    .map((found): RunningTsukumo => ({ ...found, cwd: undefined, startHead: undefined }))
  return [...confirmed, ...unlocated].toSorted((a, b) => a.port - b.port)
}

function devHomesUnder(home: string): readonly string[] {
  const dir = tsukumoHomePath("dev", home)
  try {
    return readdirSync(dir).map((name) => join(dir, name))
  } catch {
    // 開発用のインスタンスを一度も起動していなければ、置き場ごと無い
    return []
  }
}
