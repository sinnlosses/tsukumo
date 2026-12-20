// 格子が tsukumo を起こして並べるときの、外の世界に触らない判断を置く。
// 子の process・所在の保存先・ログのファイルを実際に扱うのは `createHubChildren`。

import { roomName } from "../../src/browser/components/frame/screen-nav/domain/room.ts"
import type { InstanceLocation } from "../../src/server/view-server/adapter/instance-location-file.ts"
import { VIEW_PORT_FALLBACK_ATTEMPTS } from "../../src/server/view-server/core/port-resolution.ts"
import { compareRoomOrder, type GridChild, roomLocations } from "./room-grid.ts"

/** 子の所在が出たかを読み直す間隔。 */
export const CHILD_POLL_INTERVAL_MS = 250

/** 子を起こしてから所在が出るまで待つ上限。過ぎた子は止めて `timeout` にする。 */
const CHILD_START_TIMEOUT_MS = 60_000

/** 格子のログのディレクトリを残す日数。名前の日時から数える。 */
const GRID_LOG_RETENTION_DAYS = 7

/** 起動トークン（`createStartupToken` の 48 桁の16進）を `t=` の後ろに持つ箇所。 */
const STARTUP_TOKEN_PATTERN = /t=[0-9a-f]{48}(?![0-9a-f])/gu

const MASKED_STARTUP_TOKEN = "t=<伏せ>"

/** `<YYYY-MM-DD-HHmmss>-<格子の pid>`。 */
const GRID_LOG_DIR_NAME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})-\d+$/u

const FAILED_REASON_LABELS = {
  "spawn-error": "起こせなかった",
  exited: "所在を書く前に終わった",
  timeout: "待っても所在が出なかったので止めた",
} satisfies Record<FailedStart["reason"], string>

const USAGE = `使い方: tsukumo-hub [N]
  N を省くと、動いている tsukumo の部屋を並べるだけ（疑似セッションは並べない。自分からは何も起こさない）
  N（1〜${String(VIEW_PORT_FALLBACK_ATTEMPTS)} の整数）を渡すと、ここで tsukumo を N 個起こして並べる
  画面を閉じても止まらない。止めるのはページの「全部止めて終わる」か Ctrl-C（ハブが起こした部屋も止まる）
  ハブが動いているあいだに打ち直すと、そのハブの画面を出す。N を渡すと、そのハブがここで N 個起こす
`

/** `usage` の `message` は使い方と範囲で、呼ぶ側が終了コード 2 で終わる。 */
export type GridArguments =
  | { readonly kind: "running" }
  | { readonly kind: "spawn"; readonly count: number }
  | { readonly kind: "usage"; readonly message: string }

/** 起こす前から決まる子の枠。起こせなかった子は pid を持たない。 */
export type ChildSlot = Omit<GridChild, "pid">

/** 子1つの起動の決着。 */
export type ChildStart =
  | { readonly kind: "located"; readonly child: GridChild; readonly location: InstanceLocation }
  | {
      readonly kind: "failed"
      readonly child: ChildSlot
      readonly reason: "spawn-error" | "exited" | "timeout"
    }

export type LocatedStart = Extract<ChildStart, { readonly kind: "located" }>

export type FailedStart = Extract<ChildStart, { readonly kind: "failed" }>

/** 全部の子が決着したあとの行き先。`abort` は1つも起きなかったときで、格子を開かずに終わる。 */
export type GridLaunchOutcome =
  | {
      readonly kind: "open"
      readonly located: readonly LocatedStart[]
      readonly failed: readonly FailedStart[]
    }
  | { readonly kind: "abort"; readonly failed: readonly FailedStart[] }

/** 書いたぶんだけ伏せて返す。行の区切りまで溜めるので、チャンクの境目で割れた起動トークンも伏せる。 */
export type LineMasker = {
  readonly push: (chunk: string) => string
  /** 溜めた行の端数を伏せて返し、空にする。 */
  readonly flush: () => string
}

/** bin の位置引数を読む。N は 10 進の数字だけを受け、1〜`VIEW_PORT_FALLBACK_ATTEMPTS` に収まるものだけ。 */
export function parseGridArguments(argv: readonly string[]): GridArguments {
  if (argv.length === 0) {
    return { kind: "running" }
  }
  const [raw] = argv
  if (argv.length > 1 || raw === undefined || !/^\d+$/u.test(raw)) {
    return usage(argv)
  }
  const count = Number(raw)
  return count >= 1 && count <= VIEW_PORT_FALLBACK_ATTEMPTS ? { kind: "spawn", count } : usage(argv)
}

/**
 * 所在の読み1回ぶんで子1つの決着を決める。まだ決まらなければ `waiting`。
 * 所在が出ていれば、そのあと子が終わっていても `located`（起きたあとに落ちた子は再読み込みでマスが消える）。
 */
export function decideChildStart(progress: {
  readonly child: GridChild
  readonly live: readonly InstanceLocation[]
  readonly exited: boolean
  readonly elapsedMs: number
}): ChildStart | { readonly kind: "waiting" } {
  const { child } = progress
  const [location] = roomLocations({ kind: "spawned", children: [child] }, progress.live)
  if (location !== undefined) {
    return { kind: "located", child, location }
  }
  if (progress.exited) {
    return { kind: "failed", child, reason: "exited" }
  }
  if (progress.elapsedMs >= CHILD_START_TIMEOUT_MS) {
    return { kind: "failed", child, reason: "timeout" }
  }
  return { kind: "waiting" }
}

export function settleStarts(starts: readonly ChildStart[]): GridLaunchOutcome {
  const located = starts.filter((start): start is LocatedStart => start.kind === "located")
  const failed = starts.filter((start): start is FailedStart => start.kind === "failed")
  return located.length === 0 ? { kind: "abort", failed } : { kind: "open", located, failed }
}

/**
 * 端末に出す部屋の一覧。起きた部屋に格子と同じ番号（`gridPorts` での位置）を付けて番号の順に並べる。
 * `gridPorts` は格子が今並べる部屋のポートの番号の順の並び。そこに無い部屋（並べない疑似セッションなど）は番号を付けず、
 * 番号のある部屋のあとに `compareRoomOrder` の順で並べる。
 * 起きなかった子は格子に出ないので、番号を付けずに起こした順で後ろへ並べる。部屋の URL（起動トークン入り）は入れない。
 */
export function formatRoomList(outcome: GridLaunchOutcome, gridPorts: readonly number[]): string {
  const rooms = (outcome.kind === "open" ? outcome.located : [])
    .map((start) => {
      const position = gridPorts.indexOf(start.location.port)
      return { start, ...(position === -1 ? {} : { number: position + 1 }) }
    })
    .toSorted(compareListedRooms)
    .map(({ start, number }) => {
      const label = number === undefined ? "-" : `${String(number)}.`
      return `${label} ${roomName(start.location.port)}（ポート ${String(start.location.port)}）  ログ: ${start.child.logPath}\n`
    })
  const failures = outcome.failed
    .toSorted((a, b) => a.child.index - b.child.index)
    .map((start) => `- ${FAILED_REASON_LABELS[start.reason]}  ログ: ${start.child.logPath}\n`)
  return [...rooms, ...failures].join("")
}

export function createLineMasker(): LineMasker {
  let pending = ""
  return {
    push: (chunk) => {
      const text = pending + chunk
      const lineEnd = text.lastIndexOf("\n") + 1
      pending = text.slice(lineEnd)
      return maskStartupToken(text.slice(0, lineEnd))
    },
    flush: () => {
      const rest = pending
      pending = ""
      return maskStartupToken(rest)
    },
  }
}

/** 名前の日時から `GRID_LOG_RETENTION_DAYS` 日を過ぎたディレクトリの名前。日時の読めない名前は返さない。 */
export function expiredGridLogDirs(
  names: readonly string[],
  now: Temporal.PlainDateTime,
): readonly string[] {
  return names.filter((name) => isExpiredGridLogDir(name, now))
}

export function gridLogDirName(at: Temporal.PlainDateTime, pid: number): string {
  const date = `${String(at.year).padStart(4, "0")}-${two(at.month)}-${two(at.day)}`
  return `${date}-${two(at.hour)}${two(at.minute)}${two(at.second)}-${String(pid)}`
}

/** 番号のある部屋を番号の順に先へ、番号の無い部屋を `compareRoomOrder` の順に後ろへ。 */
function compareListedRooms(
  a: { readonly start: LocatedStart; readonly number?: number },
  b: { readonly start: LocatedStart; readonly number?: number },
): number {
  if (a.number !== undefined && b.number !== undefined) {
    return a.number - b.number
  }
  if (a.number === undefined && b.number === undefined) {
    return compareRoomOrder(a.start.location, b.start.location)
  }
  return a.number === undefined ? 1 : -1
}

function maskStartupToken(text: string): string {
  return text.replaceAll(STARTUP_TOKEN_PATTERN, MASKED_STARTUP_TOKEN)
}

function usage(argv: readonly string[]): GridArguments {
  return { kind: "usage", message: `受け取った引数: ${argv.join(" ")}\n${USAGE}` }
}

function isExpiredGridLogDir(name: string, now: Temporal.PlainDateTime): boolean {
  if (!GRID_LOG_DIR_NAME_PATTERN.test(name)) {
    return false
  }
  try {
    const createdAt = Temporal.PlainDateTime.from(
      name.replace(GRID_LOG_DIR_NAME_PATTERN, "$1-$2-$3T$4:$5:$6"),
    )
    return Temporal.PlainDateTime.compare(createdAt.add({ days: GRID_LOG_RETENTION_DAYS }), now) < 0
  } catch {
    return false
  }
}

function two(n: number): string {
  return String(n).padStart(2, "0")
}
