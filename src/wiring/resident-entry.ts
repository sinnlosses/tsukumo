// 端末の入口。常駐のサーバを探し、無ければ起動して、打った cwd で開くことを頼む。`--stop` ではサーバの終了を頼む。

import { resolve } from "node:path"
import process from "node:process"
import { setTimeout as delay } from "node:timers/promises"

import { isDefined, pickBy } from "remeda"

import { isProcessAlive } from "../server/adapter/lib/process-alive.ts"
import { createServerClock } from "../server/adapter/local-time.ts"
import { ENV_NAMES } from "../server/core/config.ts"
import { askResidentServer } from "../server/resident/adapter/resident-client.ts"
import {
  launchResidentServer,
  type LaunchedServer,
} from "../server/resident/adapter/resident-launch.ts"
import {
  defaultServerPlace,
  readServerStanding,
} from "../server/resident/adapter/server-location-file.ts"
import { defaultServerLogDir, readServerLogTail } from "../server/resident/adapter/server-log.ts"
import {
  type Confirmation,
  terminalConfirmation,
} from "../server/resident/adapter/terminal-confirmation.ts"
import { decideEntryStep, type EntryFailure } from "../server/resident/core/entry-step.ts"
import type { ResidentAnswer } from "../server/resident/core/resident-request.ts"
import type { ServerLocation } from "../server/resident/core/server-standing.ts"
import { interruptionAlertOf, type SessionCensus } from "../shared/session/session-census.ts"

/** サーバが頼みを受けるまで待つ上限。 */
const ENTRY_TIMEOUT_MS = 30_000
/** サーバが件数を答えるまでと、頼んでから終わるまでの、それぞれを待つ上限。 */
const STOP_TIMEOUT_MS = 10_000
const STANDING_POLL_INTERVAL_MS = 50

const LOG_TAIL_LINES = 20

export type Terminal = {
  readonly env: Readonly<Record<string, string | undefined>>
  readonly cwd: string
}

/** `terminal` の cwd で開くことを常駐のサーバに頼み、終了コードを返す。セッションを加えるか、ページを前に出すだけかはサーバが決める。 */
export async function enterResidentServer(
  terminal: Terminal,
  checkoutRoot: string,
): Promise<number> {
  const now = createServerClock()
  const deadline = now() + ENTRY_TIMEOUT_MS
  const timedOut = (): boolean => now() >= deadline
  let launched: LaunchedServer | undefined

  for (;;) {
    const step = decideEntryStep({
      standing: readServerStanding(defaultServerPlace()),
      launched: launched?.standing() ?? "none",
      timedOut: timedOut(),
    })
    switch (step.kind) {
      case "start":
        launched = launchResidentServer({
          checkoutRoot,
          env: serverEnvOf(terminal),
          logDir: defaultServerLogDir(),
          now,
        })
        break
      case "wait":
        break
      case "fail":
        return reportNoServer(step.reason, launched)
      case "ask": {
        const reply = await askResidentServer(step.location, {
          kind: "add",
          cwd: terminal.cwd,
          env: pickBy(terminal.env, isDefined),
        })
        if (reply.kind === "broken") {
          process.stderr.write(
            "tsukumo: 常駐のサーバの答えが途中で切れた（セッションは加わっているかもしれない）\n",
          )
          return 1
        }
        if (reply.kind === "answered" && reply.answer.kind !== "stopping") {
          return reportAnswer(reply.answer)
        }
        if (timedOut()) {
          return reportNoServer("timeout", launched)
        }
        break
      }
    }
    await delay(STANDING_POLL_INTERVAL_MS)
  }
}

/**
 * 常駐のサーバを終わらせ、終了コードを返す。動いていなければ 0。
 * 止める前に `confirm` で確かめる。聞けない（undefined）ときは、途切れるセッションが無い場合だけ止める。
 */
export async function stopResidentServer(confirm = terminalConfirmation()): Promise<number> {
  const deadline = AbortSignal.timeout(STOP_TIMEOUT_MS)
  while (!deadline.aborted) {
    const standing = readServerStanding(defaultServerPlace())
    if (standing.kind === "absent") {
      process.stdout.write("tsukumo: 常駐のサーバは動いていない\n")
      return 0
    }
    if (standing.kind === "running") {
      const reply = await askResidentServer(standing.location, { kind: "survey" }, deadline)
      if (reply.kind === "answered" && reply.answer.kind === "surveyed") {
        return stopSurveyedServer(standing.location, reply.answer.census, confirm)
      }
    }
    await delay(STANDING_POLL_INTERVAL_MS)
  }
  return reportStillRunning()
}

async function stopSurveyedServer(
  location: ServerLocation,
  census: SessionCensus,
  confirm?: Confirmation,
): Promise<number> {
  const alert = interruptionAlertOf(census, "止める")
  if (confirm === undefined && alert !== "") {
    process.stderr.write(`tsukumo: ${alert}端末から打つと、確かめてから止める\n`)
    return 1
  }
  if (confirm !== undefined && !(await confirm(`${alert}常駐のサーバを止める？ [y/N] `))) {
    process.stdout.write("tsukumo: 止めなかった\n")
    return 1
  }
  const deadline = AbortSignal.timeout(STOP_TIMEOUT_MS)
  // 答えが読めなくても、頼みは届いたかもしれない。終わったかは pid で確かめる。
  await askResidentServer(location, { kind: "stop" }, deadline)
  while (isProcessAlive(location.pid)) {
    if (deadline.aborted) {
      return reportStillRunning()
    }
    await delay(STANDING_POLL_INTERVAL_MS)
  }
  process.stdout.write("tsukumo: 常駐のサーバを止めた\n")
  return 0
}

function reportStillRunning(): number {
  process.stderr.write(
    `tsukumo: 常駐のサーバが ${String(STOP_TIMEOUT_MS / 1_000)} 秒のうちに終わらなかった\nログ: ${defaultServerLogDir()}\n`,
  )
  return 1
}

/**
 * サーバに継がせる環境。サーバの cwd は打った場所と違うので、相対パスのホームは絶対パスに直す。
 * 渡されていないホームは足さない。足すと claude の子へ伝わり、その中で起動した開発用のインスタンスが本体のホームを使う。
 */
function serverEnvOf({ env, cwd }: Terminal): Terminal["env"] {
  const home = env[ENV_NAMES.home.name]?.trim()
  return home === undefined || home === ""
    ? env
    : { ...env, [ENV_NAMES.home.name]: resolve(cwd, home) }
}

function reportAnswer(answer: ResidentAnswer): number {
  switch (answer.kind) {
    case "added":
    case "kept":
      if (answer.view.kind === "failed") {
        process.stderr.write(`tsukumo: ビューのタブを開けなかった: ${answer.view.reason}\n`)
      }
      process.stdout.write(`tsukumo is running\n  ${answer.url}\n`)
      return 0
    case "refused":
      process.stderr.write(`tsukumo: ${answer.reason}\n`)
      return 1
    case "surveyed":
    case "stopping":
      process.stderr.write("tsukumo: 常駐のサーバが頼みと違う答えを返した\n")
      return 1
  }
}

function reportNoServer(reason: EntryFailure, launched?: LaunchedServer): number {
  process.stderr.write(
    reason === "exited"
      ? "tsukumo: 常駐のサーバが起動の途中で終わった\n"
      : `tsukumo: 常駐のサーバが ${String(ENTRY_TIMEOUT_MS / 1_000)} 秒のうちに頼みを受けなかった\n`,
  )
  if (launched !== undefined) {
    const tail = readServerLogTail(launched.logPath, LOG_TAIL_LINES)
    process.stderr.write([...tail, `ログ: ${launched.logPath}`, ""].join("\n"))
  }
  return 1
}
