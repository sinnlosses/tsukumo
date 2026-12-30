// 休止のラッパー。`SessionDriver` の形のまま、中の駆動を閉じて休止し、次の依頼で同じセッションを `resume` で起こし直す。
// 閉じた中の駆動があとから流すイベントはここで捨てるので、外の代・占有の印・`onLaunch` の観測は休止を終わりと見ない。

import type { HibernationFootprint } from "../../../shared/diagnostic/hibernation.ts"
import type { EffortLevel, PermissionMode } from "../../../shared/session/run-setting-value.ts"
import { UNAVAILABLE_SESSION_DIGEST } from "../../../shared/session/session-digest.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"
import type { SessionId } from "../../../shared/session/session-id.ts"
import { UNAVAILABLE_SESSION_TURN_LIST } from "../../../shared/session/session-turn-list.ts"
import {
  type ContextUsageReport,
  HIBERNATING_CONTEXT_USAGE,
  UNAVAILABLE_CONTEXT_USAGE,
} from "../../../shared/usage/context-usage.ts"
import {
  HIBERNATING_PLAN_USAGE,
  type PlanUsageReport,
  UNAVAILABLE_PLAN_USAGE,
} from "../../../shared/usage/plan-usage.ts"
import type {
  AwakeDriver,
  HibernationCarry,
  SessionDriver,
  SessionStart,
} from "./session-driver.ts"

export type LaunchSettings = {
  readonly model: string
  readonly effort: EffortLevel
  readonly permissionMode: PermissionMode
}

/** 作ったその場で中の駆動を起こすか、休止で始めて最初の依頼まで起こさないか。 */
export type DriverBeginning = "awake" | "dormant"

/** 休止から起こしてから足跡を書くまでの計測。 */
type WakeClock = {
  readonly wokeAt: number
  readonly hibernatedMs: number
  readonly sessionInfoMs?: number
}

type Awake = {
  readonly kind: "awake"
  readonly inner: AwakeDriver
  /** 次に起こすときの起こし方。`session-info` が届くたびに、その ID の `resume` に置き換わる。 */
  readonly start: SessionStart
  readonly launchedWith: LaunchSettings
  readonly wake?: WakeClock
}

type Hibernating = {
  readonly kind: "hibernating"
  readonly start: SessionStart
  readonly settings: LaunchSettings
  readonly since: number
}

/** ラッパーの相。中の駆動は `awake` の中にだけ居るので、休止中に閉じた駆動へ送る形が書けない。 */
type HibernationPhase = Awake | Hibernating | { readonly kind: "closed" }

/** 起こしてから最初のモデルの出力と数えるイベント。仕事のターンの頭はたいてい `speak` の呼び出しで、本文の断片より先に届く。 */
const MODEL_OUTPUT_KINDS = [
  "partial-utterance",
  "utterance",
  "speak-called",
  "report-drafting",
  "report",
  "work-plan-called",
  "tool-started",
] as const satisfies readonly SessionEvent["kind"][]

export function createHibernatingDriver(options: {
  readonly launch: (
    start: SessionStart,
    settings: LaunchSettings,
    onEvent: (event: SessionEvent) => void,
  ) => AwakeDriver
  readonly start: SessionStart
  readonly begins: DriverBeginning
  readonly settings: LaunchSettings
  readonly onEvent: (event: SessionEvent) => void
  readonly now: () => number
  readonly diagnose: (footprint: HibernationFootprint) => void
}): SessionDriver {
  // 中の駆動は起こされている途中にも同期でイベントを流すので、今の駆動の番号は相の外で数え、相は起こす前に置いておく。
  let epoch = 0
  let phase: HibernationPhase = { kind: "closed" }
  // 休止で閉じた駆動の子も、休止した直後はまだ動いている。
  let lastClosing = Promise.resolve()
  let lastContextUsage: ContextUsageReport = UNAVAILABLE_CONTEXT_USAGE
  // 休止中に返すプラン使用量。読めた値には読めた時刻を付けておき、今取った値として見えないようにする。
  let lastPlanUsage: PlanUsageReport = UNAVAILABLE_PLAN_USAGE
  let readSessionDigest: AwakeDriver["readSessionDigest"] = readUnavailableSessionDigest

  const launch = (start: SessionStart, settings: LaunchSettings): AwakeDriver => {
    epoch += 1
    const launchedEpoch = epoch
    return options.launch(start, settings, (event) => {
      if (launchedEpoch !== epoch) {
        return
      }
      if (phase.kind === "awake") {
        phase = advanceAwake(phase, event, options.now(), options.diagnose)
      }
      options.onEvent(event)
    })
  }

  const leave = (awake: Awake): void => {
    epoch += 1
    lastClosing = awake.inner.close()
    if (awake.wake !== undefined) {
      options.diagnose(footprintOf(awake.wake))
    }
  }

  const enter = (start: SessionStart, settings: LaunchSettings, clock?: WakeClock): AwakeDriver => {
    const inner = launch(start, settings)
    readSessionDigest = inner.readSessionDigest
    phase = {
      kind: "awake",
      inner,
      start,
      launchedWith: settings,
      ...(clock === undefined ? {} : { wake: clock }),
    }
    return inner
  }

  const wake = (from: Hibernating): AwakeDriver => {
    const wokeAt = options.now()
    const inner = enter(from.start, from.settings, { wokeAt, hibernatedMs: wokeAt - from.since })
    options.onEvent({ kind: "driver-dormancy-changed", dormant: false })
    return inner
  }

  /** 相を置き換えてから知らせる。受けた側が入れ子で駆動を呼んでも、休止した相を見る。 */
  const fallDormant = (start: SessionStart, settings: LaunchSettings): void => {
    phase = { kind: "hibernating", start, settings, since: options.now() }
    options.onEvent({ kind: "driver-dormancy-changed", dormant: true })
  }

  const whenAwake = <T>(ask: (inner: AwakeDriver) => T, otherwise: T): T =>
    phase.kind === "awake" ? ask(phase.inner) : otherwise

  const sendPrompt = (send: (inner: AwakeDriver) => void): void => {
    switch (phase.kind) {
      case "awake":
        send(phase.inner)
        return
      case "hibernating":
        send(wake(phase))
        return
      case "closed":
        return
      default:
        return phase satisfies never
    }
  }

  const changeSetting = (
    change: (inner: AwakeDriver) => Promise<void>,
    rewrite: (current: LaunchSettings) => LaunchSettings,
    confirmation: SessionEvent,
  ): Promise<void> => {
    switch (phase.kind) {
      case "awake":
        return change(phase.inner)
      case "hibernating":
        phase = { ...phase, settings: rewrite(phase.settings) }
        options.onEvent(confirmation)
        return Promise.resolve()
      case "closed":
        return Promise.resolve()
      default:
        return phase satisfies never
    }
  }

  switch (options.begins) {
    case "awake":
      enter(options.start, options.settings)
      break
    case "dormant":
      fallDormant(options.start, options.settings)
      break
  }

  return {
    prompt: (prompt, opening, target) => {
      sendPrompt((inner) => inner.prompt(prompt, opening, target))
    },
    promptWithoutRecord: (text) => {
      sendPrompt((inner) => inner.promptWithoutRecord(text))
    },
    interrupt: () => whenAwake((inner) => inner.interrupt(), Promise.resolve()),
    answer: (id, answer) => whenAwake((inner) => inner.answer(id, answer), false),
    pending: () => whenAwake((inner) => inner.pending(), []),
    readContextUsage: () =>
      whenAwake(
        async (inner) => {
          const report = await inner.readContextUsage()
          if (report.kind === "ready") {
            lastContextUsage = report
          }
          return report
        },
        Promise.resolve(
          lastContextUsage.kind === "unavailable" ? HIBERNATING_CONTEXT_USAGE : lastContextUsage,
        ),
      ),
    readPlanUsage: () =>
      whenAwake(
        async (inner) => {
          const report = await inner.readPlanUsage()
          if (report.kind !== "unavailable") {
            lastPlanUsage = report.kind === "ready" ? { ...report, takenAt: options.now() } : report
          }
          return report
        },
        Promise.resolve(
          lastPlanUsage.kind === "unavailable" ? HIBERNATING_PLAN_USAGE : lastPlanUsage,
        ),
      ),
    readSessionDigest: (sessionId) => readSessionDigest(sessionId),
    readSessionTurns: (sessionId) =>
      whenAwake(
        (inner) => inner.readSessionTurns(sessionId),
        Promise.resolve(UNAVAILABLE_SESSION_TURN_LIST),
      ),
    setModel: (model) =>
      changeSetting(
        (inner) => inner.setModel(model),
        (current) => ({ ...current, model }),
        { kind: "model-changed", model },
      ),
    setEffort: (effort) =>
      changeSetting(
        (inner) => inner.setEffort(effort),
        (current) => ({ ...current, effort }),
        { kind: "effort-changed", effort },
      ),
    setPermissionMode: (mode) =>
      changeSetting(
        (inner) => inner.setPermissionMode(mode),
        (current) => ({ ...current, permissionMode: mode }),
        { kind: "permission-mode-changed", mode },
      ),
    noteUserTitle: () => {
      whenAwake((inner) => inner.noteUserTitle(), undefined)
    },
    ended: () => {
      switch (phase.kind) {
        case "awake":
          return phase.inner.ended()
        case "hibernating":
          return false
        case "closed":
          return true
        default:
          return phase satisfies never
      }
    },
    close: () => {
      if (phase.kind === "awake") {
        leave(phase)
      }
      phase = { kind: "closed" }
      return lastClosing
    },
    hibernate: (carry) => {
      // 終わった駆動を休止すると、落ちたセッションが次の依頼で生き返る。
      if (phase.kind !== "awake" || phase.inner.ended()) {
        return
      }
      const awake = phase
      leave(awake)
      fallDormant(awake.start, carriedSettings(awake.launchedWith, carry))
    },
  }
}

function readUnavailableSessionDigest(): ReturnType<AwakeDriver["readSessionDigest"]> {
  return Promise.resolve(UNAVAILABLE_SESSION_DIGEST)
}

/** 起きている相に届いた今の駆動のイベント1件で、起こし方と計測を進める。最初のモデルの出力で足跡を書いて計測を外す。 */
function advanceAwake(
  awake: Awake,
  event: SessionEvent,
  now: number,
  diagnose: (footprint: HibernationFootprint) => void,
): Awake {
  const started = event.kind === "session-info" ? resumedAs(awake, event.sessionId, now) : awake
  if (started.wake === undefined || !MODEL_OUTPUT_KINDS.some((kind) => kind === event.kind)) {
    return started
  }
  diagnose(footprintOf(started.wake, now - started.wake.wokeAt))
  return {
    kind: "awake",
    inner: started.inner,
    start: started.start,
    launchedWith: started.launchedWith,
  }
}

function resumedAs(awake: Awake, sessionId: SessionId, now: number): Awake {
  const resumed: Awake = { ...awake, start: { kind: "resume", sessionId } }
  if (awake.wake === undefined || awake.wake.sessionInfoMs !== undefined) {
    return resumed
  }
  return { ...resumed, wake: { ...awake.wake, sessionInfoMs: now - awake.wake.wokeAt } }
}

function carriedSettings(launchedWith: LaunchSettings, carry: HibernationCarry): LaunchSettings {
  return {
    model: carry.model ?? launchedWith.model,
    effort: carry.effort ?? launchedWith.effort,
    permissionMode: carry.permissionMode ?? launchedWith.permissionMode,
  }
}

function footprintOf(wake: WakeClock, firstOutputMs?: number): HibernationFootprint {
  return {
    flow: "hibernation",
    at: wake.wokeAt,
    hibernatedMs: wake.hibernatedMs,
    ...(wake.sessionInfoMs === undefined ? {} : { sessionInfoMs: wake.sessionInfoMs }),
    ...(firstOutputMs === undefined ? {} : { firstOutputMs }),
  }
}
