// ハブが頼まれた cwd で tsukumo を子として起こし、所在が出るまで待ち、子の出力を起動トークンを伏せてログへ書き、まとめて止める。
// 子の process・ログのディレクトリとファイル・続きの番号・待ちの時計はこのファイルの閉包だけが持ち、外へは `HubChildren` の手綱だけを返す。
// 子は detached にしない。Ctrl-C と端末を閉じたときの合図は、同じプロセスグループの子にもカーネルから直に届く。
// 子の環境変数はハブのものを継ぐ（打ち直した側の環境は渡らない）。

import { spawn } from "node:child_process"
import { closeSync, mkdirSync, openSync, readdirSync, rmSync, writeSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { omit } from "remeda"

import { tsukumoHomePath } from "../../src/server/adapter/tsukumo-home.ts"
import { ENV_NAMES } from "../../src/server/core/config.ts"
import {
  defaultInstanceLocationDir,
  type InstanceLocation,
} from "../../src/server/view-server/adapter/instance-location-file.ts"
import { readLiveInstanceLocations } from "../shared/live-instance-location.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import {
  CHILD_POLL_INTERVAL_MS,
  type ChildSlot,
  type ChildStart,
  createLineMasker,
  decideChildStart,
  expiredGridLogDirs,
  gridLogDirName,
} from "./grid-launch.ts"
import type { GridChild } from "./room-grid.ts"

/** SIGTERM から SIGKILL へ切り替えるまでの猶予。 */
const CHILD_STOP_GRACE_MS = 10_000

/** ログには伏せても子の出力が入るので、利用者だけが読める権限にする。 */
const GRID_LOG_DIR_MODE = 0o700
const GRID_LOG_FILE_MODE = 0o600

/** ハブ1つに1つ。 */
export type HubChildren = {
  /** `cwd` で `count` 個起こし、起こした順の決着で解ける。止めたあとは起こさずに空で解ける。 */
  readonly launch: (request: {
    readonly count: number
    readonly cwd: string
  }) => Promise<readonly ChildStart[]>
  /** 所在が出た子。起こした順。 */
  readonly located: () => readonly GridChild[]
  /** 起こした全部の子へ SIGTERM、猶予のうちに終わらない子へ SIGKILL。2回目以降は同じ Promise を返す。 */
  readonly stop: () => Promise<void>
}

type LaunchedChild = {
  readonly settled: Promise<ChildStart>
  /** 子のプロセスが終わったら解ける（起こせなかった子は close で解ける）。 */
  readonly ended: Promise<void>
  readonly check: (live: readonly InstanceLocation[], elapsedMs: number) => void
  readonly kill: (signal: NodeJS.Signals) => void
}

/**
 * ハブと同じチェックアウトの bin/tsukumo を起こす持ち主を作る。番号は起こした全部の子で 1 から続け、
 * 出力は `<ログのディレクトリ>/<番号>.log` へ書く。ログのディレクトリは最初の `launch` で作る（起こさないハブは作らない）。
 */
export function createHubChildren(): HubChildren {
  const entry = join(REPOSITORY_ROOT, "bin", "tsukumo")
  const env = {
    ...omit(process.env, [ENV_NAMES.viewPort.name]),
    [ENV_NAMES.openView.name]: "0",
  }
  let logDir: string | undefined
  let children: readonly LaunchedChild[] = []
  let located: readonly GridChild[] = []
  let stopped: Promise<void> | undefined
  return {
    launch: async ({ count, cwd }) => {
      if (stopped !== undefined) {
        return []
      }
      logDir ??= prepareGridLogDir()
      const dir = logDir
      const firstIndex = children.length + 1
      const batch = Array.from({ length: count }, (_, offset) =>
        startChild(entry, env, cwd, {
          index: firstIndex + offset,
          logPath: join(dir, `${String(firstIndex + offset)}.log`),
        }),
      )
      children = [...children, ...batch]
      for (const child of batch) {
        void child.settled.then((start) => {
          if (start.kind === "located") {
            located = [...located, start.child].toSorted((a, b) => a.index - b.index)
          }
        })
      }
      return settleBatch(batch)
    },
    located: () => located,
    stop: () => {
      stopped ??= stopChildren(children)
      return stopped
    },
  }
}

/** 名前の日時から期限を過ぎた格子のログを消し、今回のディレクトリを作ってパスを返す。 */
function prepareGridLogDir(): string {
  const root = tsukumoHomePath("hubLog")
  const now = Temporal.Now.plainDateTimeISO()
  mkdirSync(root, { recursive: true, mode: GRID_LOG_DIR_MODE })
  for (const name of expiredGridLogDirs(readdirSync(root), now)) {
    rmSync(join(root, name), { recursive: true, force: true })
  }
  const dir = join(root, gridLogDirName(now, process.pid))
  mkdirSync(dir, { mode: GRID_LOG_DIR_MODE })
  return dir
}

/** 起こした組の所在を間を置いて読み直し、全員が決着したら起こした順の決着で解ける。 */
function settleBatch(batch: readonly LaunchedChild[]): Promise<readonly ChildStart[]> {
  const startedAt = performance.now()
  const poll = setInterval(() => {
    const live = readLiveInstanceLocations(defaultInstanceLocationDir())
    const elapsedMs = performance.now() - startedAt
    for (const child of batch) {
      child.check(live, elapsedMs)
    }
  }, CHILD_POLL_INTERVAL_MS)
  const settled = Promise.all(batch.map((child) => child.settled))
  void settled.then(() => {
    clearInterval(poll)
  })
  return settled
}

function startChild(
  entry: string,
  env: NodeJS.ProcessEnv,
  cwd: string,
  slot: ChildSlot,
): LaunchedChild {
  const log = openSync(slot.logPath, "w", GRID_LOG_FILE_MODE)
  const child = spawn(entry, [], { stdio: ["ignore", "pipe", "pipe"], env, cwd })
  const maskers = [child.stdout, child.stderr].map((stream) => {
    const masker = createLineMasker()
    stream.setEncoding("utf8")
    stream.on("data", (chunk: string) => {
      writeSync(log, masker.push(chunk))
    })
    return masker
  })
  const { promise: settled, resolve: settle } = Promise.withResolvers<ChildStart>()
  const { promise: ended, resolve: end } = Promise.withResolvers<void>()
  let exited = false
  let decided = false
  const decide = (start: ChildStart) => {
    decided = true
    settle(start)
  }

  child.once("exit", () => {
    exited = true
    end()
  })
  // 起こせなかった子には exit が来ず、error のあとに close だけが来る。
  child.on("error", (error) => {
    if (child.pid === undefined && !decided) {
      writeSync(log, `起こせなかった: ${error.message}\n`)
      decide({ kind: "failed", child: slot, reason: "spawn-error" })
    }
  })
  child.once("close", () => {
    for (const masker of maskers) {
      writeSync(log, masker.flush())
    }
    closeSync(log)
    end()
  })

  return {
    settled,
    ended,
    check: (live, elapsedMs) => {
      const { pid } = child
      if (decided || pid === undefined) {
        return
      }
      const start = decideChildStart({ child: { ...slot, pid }, live, exited, elapsedMs })
      if (start.kind === "waiting") {
        return
      }
      decide(start)
      if (start.kind === "failed" && start.reason === "timeout") {
        child.kill("SIGTERM")
      }
    },
    kill: (signal) => {
      child.kill(signal)
    },
  }
}

async function stopChildren(children: readonly LaunchedChild[]): Promise<void> {
  for (const child of children) {
    child.kill("SIGTERM")
  }
  const escalation = setTimeout(() => {
    for (const child of children) {
      child.kill("SIGKILL")
    }
  }, CHILD_STOP_GRACE_MS)
  await Promise.all(children.map((child) => child.ended))
  clearTimeout(escalation)
}
