// ハブが頼まれた cwd で tsukumo を子として1つずつ起こし、所在が出るまで待ち、子の出力を起動トークンを伏せてログへ書き、1つずつか全部を止める。
// 子を起こす前の準備（作業ツリーを作る・依存を入れる）は受け取った関数に任せ、そのあいだも同じ行の子の今として持つ。
// 子の今（`HubChildState`）と版の数・子の process・ログのディレクトリ・続きの番号・所在の読み直しの時計はこのファイルの閉包だけが持ち、
// 外へは `HubChildren` の手綱だけを返す。子の今を変えるのは `nextChildState` だけ。
// 子は detached にしない。Ctrl-C と端末を閉じたときの合図は、同じプロセスグループの子にもカーネルから直に届く。
// 子の環境変数はハブのものを継ぐ（打ち直した側の環境は渡らない）。

import { spawn } from "node:child_process"
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readdirSync,
  rmSync,
  writeSync,
} from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { omit } from "remeda"

import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { tsukumoHomePath } from "../../src/server/adapter/tsukumo-home.ts"
import { ENV_NAMES } from "../../src/server/core/config.ts"
import { defaultInstanceLocationDir } from "../../src/server/view-server/adapter/instance-location-file.ts"
import { readLiveInstanceLocations } from "../shared/live-instance-location.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import {
  CHILD_POLL_INTERVAL_MS,
  type ChildStart,
  createLineMasker,
  decideChildStart,
  expiredGridLogDirs,
  gridLogDirName,
} from "./grid-launch.ts"
import {
  type ChildPlace,
  childPlaceOf,
  type HubChildEvent,
  type HubChildState,
  nextChildState,
  type PreparationOutcome,
  type PreparationReport,
  type PreparingStep,
} from "./room-slot.ts"

/** SIGTERM から SIGKILL へ切り替えるまでの猶予。 */
const CHILD_STOP_GRACE_MS = 10_000

/** ログには伏せても子の出力が入るので、利用者だけが読める権限にする。 */
const GRID_LOG_DIR_MODE = 0o700
const GRID_LOG_FILE_MODE = 0o600

/** `hub-stopping` はハブを止めている最中（止めたあと）で、起こさない。 */
export type StartChildResult =
  | { readonly kind: "started"; readonly index: number }
  | { readonly kind: "hub-stopping" }

/** `dismissed` はプロセスの無い行（失敗・準備中・起こせなかった起動中）を消しただけ。 */
export type StopChildResult = "stopped" | "dismissed" | "missing"

/** `busy` は止めている最中の子で、何もしない。 */
export type RestartChildResult =
  | StartChildResult
  | { readonly kind: "busy" }
  | { readonly kind: "missing" }

/** ハブ1つに1つ。子の宛先は子の番号（`HubChildState` の `index`・`child.index`）だけ。 */
export type HubChildren = {
  /** `cwd` で1つ起こして起動中にし、子の番号を返す。 */
  readonly start: (cwd: string) => StartChildResult
  /**
   * 準備中の行を出して `prepare` を走らせ、`ready` で決着したら `place.cwd` で子を起こして起動中にする。子の番号を返す。
   * 準備の失敗は失敗の行にする。行が消えた・ハブを止めたあとに準備が済んでも子を起こさない。
   */
  readonly startPrepared: (
    place: { readonly cwd: string; readonly repositoryCwd: string },
    prepare: (report: PreparationReport) => Promise<PreparationOutcome>,
  ) => StartChildResult
  /** `start` を `count` 回呼び（呼んだ時点で起動中の行が出る）、起こした順の決着で解ける。止めたあとは起こさずに空で解ける。 */
  readonly launch: (request: {
    readonly count: number
    readonly cwd: string
  }) => Promise<readonly ChildStart[]>
  /** 子を止めて終わるまで待つ。止めている最中の子は同じ終わりを待ち、何度打っても同じ終わりにする。 */
  readonly stopChild: (index: number) => Promise<StopChildResult>
  /** 動いている・起動中の子は止めて終わるのを待ち、失敗の行は消してから、同じ cwd で起こす。 */
  readonly restartChild: (index: number) => Promise<RestartChildResult>
  /** 子の今を番号の順に。 */
  readonly states: () => readonly HubChildState[]
  /** 子の今が変わるたびに1つ上がる。 */
  readonly revision: () => number
  /** 全部の子を止める。どの子も先に「止める」に通すので、自分で終わった扱いの失敗にしない。2回目以降は同じ Promise を返す。 */
  readonly stop: () => Promise<void>
}

/** 起こした子のプロセス1つ。準備のあいだは pid を持たず、`terminate` が準備を止めてその決着を待つ。 */
type ChildProcessHandle = {
  readonly pid?: number
  readonly startedAt: number
  readonly hasExited: () => boolean
  /** SIGTERM、猶予のうちに終わらなければ SIGKILL。何度呼んでも同じ終わりを待つ。 */
  readonly terminate: () => Promise<void>
  readonly kill: (signal: NodeJS.Signals) => void
}

type ChildEntry = {
  readonly index: number
  readonly state: HubChildState
  readonly process: ChildProcessHandle
  readonly settle: (start: ChildStart) => void
  readonly settled: Promise<ChildStart>
}

/**
 * ハブと同じチェックアウトの bin/tsukumo を起こす持ち主を作る。番号は起こした全部の子で 1 から続け、
 * 出力は `<ログのディレクトリ>/<番号>.log` へ書く。ログのディレクトリは最初の `start` で作る（起こさないハブは作らない）。
 * 所在の読み直しは、起動中の子があるあいだだけ1本の時計で回す。
 */
export function createHubChildren(): HubChildren {
  const entry = join(REPOSITORY_ROOT, "bin", "tsukumo")
  const env = {
    ...omit(process.env, [ENV_NAMES.viewPort.name]),
    [ENV_NAMES.openView.name]: "0",
  }
  let logDir: string | undefined
  let nextIndex = 1
  let entries: readonly ChildEntry[] = []
  let revision = 0
  let poll: NodeJS.Timeout | undefined
  let stopped: Promise<void> | undefined

  function find(index: number): ChildEntry | undefined {
    return entries.find((candidate) => candidate.index === index)
  }

  /** `handle` は、今が変わったときだけ同じ置き換えで子の process を差し替える。 */
  function apply(index: number, event: HubChildEvent, handle?: ChildProcessHandle): void {
    const current = find(index)
    const next = current === undefined ? undefined : nextChildState(current.state, event)
    if (current === undefined || next === current.state) {
      return
    }
    entries =
      next === undefined
        ? entries.filter((candidate) => candidate !== current)
        : entries.map((candidate) =>
            candidate === current
              ? { ...current, state: next, ...(handle === undefined ? {} : { process: handle }) }
              : candidate,
          )
    revision += 1
    if (current.state.kind === "starting" && event.kind === "stop") {
      current.settle({ kind: "failed", child: childPlaceOf(current.state), reason: "exited" })
    }
  }

  function checkStarting(): void {
    const starting = entries.filter((candidate) => candidate.state.kind === "starting")
    if (starting.length === 0) {
      clearInterval(poll)
      poll = undefined
      return
    }
    const live = readLiveInstanceLocations(defaultInstanceLocationDir())
    for (const child of starting) {
      const { pid } = child.process
      if (pid === undefined) {
        continue
      }
      const decided = decideChildStart({
        child: { ...childPlaceOf(child.state), pid },
        live,
        exited: child.process.hasExited(),
        elapsedMs: performance.now() - child.process.startedAt,
      })
      if (decided.kind === "waiting") {
        continue
      }
      child.settle(decided)
      apply(
        child.index,
        decided.kind === "located"
          ? { kind: "located" }
          : { kind: "start-failed", reason: decided.reason },
      )
      if (decided.kind === "located" && child.process.hasExited()) {
        // 起動中に届いた終わりは表が捨てるので、所在と同じ読みで見えた終わりをここで渡す。
        apply(child.index, { kind: "exited" })
      }
      if (decided.kind === "failed" && decided.reason === "timeout") {
        child.process.kill("SIGTERM")
      }
    }
  }

  /** 次の子の番号とログのパスを取る。ハブを止めたあとは取らない。 */
  function allocate(cwd: string): ChildPlace | undefined {
    if (stopped !== undefined) {
      return undefined
    }
    logDir ??= prepareGridLogDir()
    const index = nextIndex
    nextIndex += 1
    return { index, cwd, logPath: join(logDir, `${String(index)}.log`) }
  }

  function spawnChild(slot: ChildPlace, settle: (start: ChildStart) => void): ChildProcessHandle {
    return startChild(entry, env, slot, (event) => {
      if (event.kind === "start-failed") {
        settle({ kind: "failed", child: slot, reason: event.reason })
      }
      apply(slot.index, event)
    })
  }

  function add(created: ChildEntry): void {
    entries = [...entries, created]
    revision += 1
  }

  function start(cwd: string): ChildEntry | undefined {
    const slot = allocate(cwd)
    if (slot === undefined) {
      return undefined
    }
    const { promise: settled, resolve: settle } = Promise.withResolvers<ChildStart>()
    const handle = spawnChild(slot, settle)
    const state: HubChildState = {
      kind: "starting",
      ...slot,
      ...(handle.pid === undefined ? {} : { pid: handle.pid }),
    }
    const created: ChildEntry = { index: slot.index, state, process: handle, settle, settled }
    add(created)
    poll ??= setInterval(checkStarting, CHILD_POLL_INTERVAL_MS)
    return created
  }

  function startResult(cwd: string): StartChildResult {
    const created = start(cwd)
    return created === undefined
      ? { kind: "hub-stopping" }
      : { kind: "started", index: created.index }
  }

  function startPrepared(
    place: { readonly cwd: string; readonly repositoryCwd: string },
    prepare: (report: PreparationReport) => Promise<PreparationOutcome>,
  ): StartChildResult {
    const slot = allocate(place.cwd)
    if (slot === undefined) {
      return { kind: "hub-stopping" }
    }
    const { promise: settled, resolve: settle } = Promise.withResolvers<ChildStart>()
    const { promise: prepared, resolve: finishPreparing } = Promise.withResolvers<void>()
    const abort = new AbortController()
    add({
      index: slot.index,
      state: {
        kind: "preparing",
        ...slot,
        step: "worktree",
        repositoryCwd: place.repositoryCwd,
      },
      process: {
        startedAt: performance.now(),
        hasExited: () => false,
        kill: () => {
          abort.abort()
        },
        terminate: () => {
          abort.abort()
          return prepared
        },
      },
      settle,
      settled,
    })
    prepare({
      step: (step) => {
        apply(slot.index, { kind: "stepped", step })
      },
      log: (text) => {
        appendFileSync(slot.logPath, text, { mode: GRID_LOG_FILE_MODE })
      },
      signal: abort.signal,
    })
      .catch((error: unknown): PreparationOutcome => ({
        kind: "failed",
        reason: preparingStepOf(slot.index),
        message: errorMessage(error),
      }))
      .then((outcome) => {
        finishPreparation(slot, outcome, settle)
      })
      .catch((error: unknown) => {
        process.stderr.write(`準備のあとで部屋を起こせなかった: ${errorMessage(error)}\n`)
      })
      .finally(finishPreparing)
    return { kind: "started", index: slot.index }
  }

  function preparingStepOf(index: number): PreparingStep {
    const state = find(index)?.state
    return state?.kind === "preparing" ? state.step : "worktree"
  }

  /** 行が準備中のまま残っていてハブも止めていなければ、準備の決着どおり子を起こすか失敗の行にする。 */
  function finishPreparation(
    slot: ChildPlace,
    outcome: PreparationOutcome,
    settle: (start: ChildStart) => void,
  ): void {
    if (find(slot.index)?.state.kind !== "preparing" || stopped !== undefined) {
      return
    }
    if (outcome.kind === "failed") {
      apply(slot.index, {
        kind: "prepare-failed",
        reason: outcome.reason,
        message: outcome.message,
      })
      return
    }
    const handle = spawnChild(slot, settle)
    apply(
      slot.index,
      { kind: "spawned", ...(handle.pid === undefined ? {} : { pid: handle.pid }) },
      handle,
    )
    poll ??= setInterval(checkStarting, CHILD_POLL_INTERVAL_MS)
  }

  /**
   * プロセスの無い行（失敗・起こせなかった起動中）は消すだけ。時間切れで止めた子が残っていても、同じ止め方で終わらせる。
   * 準備中の行は消して準備を止め、準備の決着を待つ。
   */
  async function stopChild(index: number): Promise<StopChildResult> {
    const target = find(index)
    if (target === undefined) {
      return "missing"
    }
    apply(index, { kind: "stop" })
    await target.process.terminate()
    return target.state.kind === "failed" || target.process.pid === undefined
      ? "dismissed"
      : "stopped"
  }

  return {
    start: startResult,
    startPrepared,
    launch: ({ count, cwd }) =>
      Promise.all(
        Array.from({ length: count }, () => start(cwd)).flatMap((created) =>
          created === undefined ? [] : [created.settled],
        ),
      ),
    stopChild,
    restartChild: async (index) => {
      const target = find(index)
      if (target === undefined) {
        return { kind: "missing" }
      }
      if (target.state.kind === "stopping") {
        return { kind: "busy" }
      }
      await stopChild(index)
      return startResult(childPlaceOf(target.state).cwd)
    },
    states: () => entries.map((candidate) => candidate.state),
    revision: () => revision,
    stop: () => {
      stopped ??= stopAll()
      return stopped
    },
  }

  async function stopAll(): Promise<void> {
    const all = entries
    for (const candidate of all) {
      apply(candidate.index, { kind: "stop" })
    }
    await Promise.all(all.map((candidate) => candidate.process.terminate()))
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

/** 子を起こし、プロセスの終わり（`exited`）と起こせなかったこと（`start-failed`）を `onEvent` へ渡す。 */
function startChild(
  entry: string,
  env: NodeJS.ProcessEnv,
  slot: ChildPlace,
  onEvent: (event: Extract<HubChildEvent, { readonly kind: "exited" | "start-failed" }>) => void,
): ChildProcessHandle {
  // 準備の出力が先に書かれていることがあるので追記で開く（子の番号は起こすたびに新しい）。
  const log = openSync(slot.logPath, "a", GRID_LOG_FILE_MODE)
  const child = spawn(entry, [], { stdio: ["ignore", "pipe", "pipe"], env, cwd: slot.cwd })
  const maskers = [child.stdout, child.stderr].map((stream) => {
    const masker = createLineMasker()
    stream.setEncoding("utf8")
    stream.on("data", (chunk: string) => {
      writeSync(log, masker.push(chunk))
    })
    return masker
  })
  const { promise: ended, resolve: end } = Promise.withResolvers<void>()
  let exited = false
  let terminated: Promise<void> | undefined

  child.once("exit", () => {
    exited = true
    end()
    onEvent({ kind: "exited" })
  })
  // 起こせなかった子には exit が来ず、error のあとに close だけが来る。
  child.on("error", (error) => {
    if (child.pid === undefined) {
      writeSync(log, `起こせなかった: ${error.message}\n`)
      onEvent({ kind: "start-failed", reason: "spawn-error" })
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
    ...(child.pid === undefined ? {} : { pid: child.pid }),
    startedAt: performance.now(),
    hasExited: () => exited,
    kill: (signal) => {
      child.kill(signal)
    },
    terminate: () => {
      terminated ??= terminate()
      return terminated
    },
  }

  async function terminate(): Promise<void> {
    child.kill("SIGTERM")
    const escalation = setTimeout(() => {
      child.kill("SIGKILL")
    }, CHILD_STOP_GRACE_MS)
    await ended
    clearTimeout(escalation)
  }
}
