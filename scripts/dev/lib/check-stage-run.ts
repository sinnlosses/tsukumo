// フェーズを子プロセス（`pnpm run <フェーズ名>`）で走らせる順の制御と、走る間のスリープの抑止。
// 型のプログラムを読む `typecheck`・`lint` の組と重いフェーズ（単体・E2E）は、検証の錠を1回占有してから起こし、
// 作業ツリーをまたいで同時に1本だけにする。
// 錠の中では組をこの順に直列に走らせ、組が全部決まってから重いフェーズを同時に起こす。ほかのフェーズは錠を待たずに同時に起こす。
// 重いフェーズの worker の数は、最初の重いフェーズを起こす直前に macOS の空きメモリの割合を1回読んで決め、1行出す。
// 空きで決めるのは E2E の数で、単体は CPU からの数。
// フェーズが落ちたら止めるのは走っている重いフェーズだけで、軽いフェーズは最後まで走らせる。

import { execFileSync, spawn } from "node:child_process"
import { readFileSync, rmSync } from "node:fs"
import { availableParallelism, tmpdir, totalmem } from "node:os"
import { join } from "node:path"
import process from "node:process"

import { once, sortBy, zip } from "remeda"

import {
  parseFailedFiles,
  parseFailedTests,
  parseLintRuleCounts,
  parsePassedTests,
  parseSelectedTestCount,
  pickStagesToStop,
  type TestRunner,
} from "./check-failure.ts"
import {
  type BufferedResult,
  createStopControl,
  lockTimedOutResult,
  NO_FAILED_FILES,
  type StopControl,
} from "./check-stage-control.ts"
import { groupStagesByLock, type LockedStages, type Stage } from "./check-stage.ts"
import { E2E_FULL_ENVIRONMENT } from "./e2e-full-guard.ts"
import {
  DEFAULT_EXCLUSION_OPTIONS,
  runInSeries,
  runWavesExclusively,
  verificationLockDirectory,
} from "./verification-lock.ts"
import {
  decideHeavyWorkers,
  type HeavyWorkers,
  type MemoryReading,
  parseMemoryReading,
} from "./worker-budget.ts"

/** 走らせているフェーズ。`stop` は自分が起こした子の pid だけに `SIGTERM` を送る。 */
type RunningStage = {
  readonly heavy: boolean
  readonly result: Promise<BufferedResult>
  readonly stop: () => void
}

/** 全フェーズが終わってから、結果を `stages` の順に並べて返す。`root` は作業ツリーの根。 */
export async function runConcurrently(
  root: string,
  stages: readonly Stage[],
): Promise<readonly BufferedResult[]> {
  const { locked, free } = groupStagesByLock(stages)
  const running = [
    ...free.flatMap((group) => startInSeries(root, group)),
    ...startExclusively(root, locked),
  ]
  const finished: BufferedResult[] = []
  const settled = await Promise.all(
    running.map(async (run) => {
      const result = await run.result
      finished.push(result)
      for (const other of pickStagesToStop(running, finished)) {
        other.stop()
      }
      return result
    }),
  )
  return sortBy(settled, (result) => stages.findIndex((stage) => stage.name === result.name))
}

/** `caffeinate -w` は自分の終了を待つので、`unref` しないと自分も終われない。 */
export function preventSleepUntilExit(): void {
  if (process.platform !== "darwin") {
    return
  }
  const keeper = spawn("caffeinate", ["-i", "-s", "-w", String(process.pid)], { stdio: "ignore" })
  keeper.on("error", (error) => {
    process.stdout.write(`スリープを止められなかった: ${String(error)}\n`)
  })
  keeper.unref()
}

function startInSeries(root: string, group: readonly Stage[]): readonly RunningStage[] {
  const runs = group.map((stage) => ({ stage, control: createStopControl() }))
  const results = runInSeries(
    runs.map(
      ({ stage, control }) =>
        () =>
          runBuffered(root, stage, control),
    ),
  )
  return zip(runs, results).map(([{ stage, control }, result]) => ({
    heavy: stage.heavy,
    result,
    stop: control.stop,
  }))
}

/**
 * 検証の錠を1回占有してから、型の組を直列に走らせ、組が全部決まってから重い段を同時に起こす。
 * 重い段の worker の数は、最初に起きる重い段が1回決め、残りの重い段も同じ決定を使う。
 * 段が無ければ錠を取らない。
 */
function startExclusively(root: string, locked: LockedStages): readonly RunningStage[] {
  const decideWorkers = once(() => announceHeavyWorkers(locked.heavy))
  const waves = [[locked.typeProgram], locked.heavy.map((stage) => [stage])]
    .map((wave) =>
      wave
        .filter((group) => group.length > 0)
        .map((group) => group.map((stage) => ({ stage, control: createStopControl() }))),
    )
    .filter((wave) => wave.length > 0)
  if (waves.length === 0) {
    return []
  }
  const results = runWavesExclusively(
    verificationLockDirectory(root),
    DEFAULT_EXCLUSION_OPTIONS,
    waves.map((wave) =>
      wave.map((group) =>
        group.map(({ stage, control }) => ({
          run: () =>
            stage.heavy
              ? runBuffered(root, stage, control, decideWorkers)
              : runBuffered(root, stage, control),
          timedOut: (message: string) => lockTimedOutResult(stage, message),
        })),
      ),
    ),
  )
  return zip(waves.flat(2), results.flat(2)).map(([{ stage, control }, result]) => ({
    heavy: stage.heavy,
    result,
    stop: control.stop,
  }))
}

/** `decideWorkers` は重いフェーズだけに渡し、止める依頼が無いときだけ引く。 */
function runBuffered(
  root: string,
  stage: Stage,
  control: StopControl,
  decideWorkers?: () => HeavyWorkers,
): Promise<BufferedResult> {
  if (control.isStopRequested()) {
    return Promise.resolve({
      name: stage.name,
      status: 1,
      failedTests: [],
      passedTests: [],
      failed: NO_FAILED_FILES,
      stopped: true,
      lockTimedOut: false,
      selectedTestCount: undefined,
      output: "",
    })
  }
  const reportPath = join(
    tmpdir(),
    `tsukumo-check-${process.pid}-${stage.name.replace(":", "-")}.json`,
  )
  const isE2e = heavyStageName(stage) === "test:e2e"
  const stageArgs =
    decideWorkers === undefined
      ? stage.args
      : [...stage.args, ...heavyArgs(isE2e, decideWorkers(), reportPath)]
  return new Promise((resolve) => {
    const child = spawn("pnpm", ["run", stage.name, ...stageArgs], {
      cwd: root,
      env: isE2e
        ? {
            ...process.env,
            ...E2E_FULL_ENVIRONMENT,
            PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath,
            PLAYWRIGHT_LAST_RUN_OUTPUT_FILE: join(root, ".check-last-run.json"),
          }
        : process.env,
      stdio: ["ignore", "pipe", "pipe"],
    })
    control.attach(child)
    const chunks: Buffer[] = []
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk))
    child.stderr.on("data", (chunk: Buffer) => chunks.push(chunk))
    child.on("close", (code) => {
      const status = code ?? 1
      const output = Buffer.concat(chunks).toString("utf8")
      resolve({
        name: stage.name,
        status,
        stopped: status !== 0 && control.isStopRequested(),
        lockTimedOut: false,
        ...readReport(root, reportPath, isE2e ? "playwright" : "vitest"),
        ...(stage.name === "lint" && status !== 0
          ? { lintRules: parseLintRuleCounts(output) }
          : {}),
        output,
      })
    })
  })
}

type StageReport = Pick<
  BufferedResult,
  "failedTests" | "passedTests" | "failed" | "selectedTestCount"
>

/** フェーズが書いた JSON レポートを読んで消す。無ければ空。 */
function readReport(root: string, reportPath: string, runner: TestRunner): StageReport {
  try {
    const json = readFileSync(reportPath, "utf8")
    return {
      failedTests: parseFailedTests(json, root, runner),
      passedTests: parsePassedTests(json, root, runner),
      failed: parseFailedFiles(json, root, runner),
      selectedTestCount: parseSelectedTestCount(json, runner),
    }
  } catch {
    return {
      failedTests: [],
      passedTests: [],
      failed: NO_FAILED_FILES,
      selectedTestCount: undefined,
    }
  } finally {
    rmSync(reportPath, { force: true })
  }
}

function heavyArgs(isE2e: boolean, workers: HeavyWorkers, reportPath: string): readonly string[] {
  return isE2e
    ? [`--workers=${workers.e2e}`, "--reporter=list,json"]
    : [
        `--maxWorkers=${workers.test}`,
        "--reporter=default",
        "--reporter=json",
        `--outputFile.json=${reportPath}`,
      ]
}

/** 走る重いフェーズに配る worker の数を決めて1行出す。空きメモリで決めるのは E2E だけ。 */
function announceHeavyWorkers(heavy: readonly Stage[]): HeavyWorkers {
  const { workers, line } = decideHeavyWorkers({
    cores: availableParallelism(),
    override: process.env.TSUKUMO_CHECK_WORKER_BUDGET,
    memory: readMemoryLevel(),
    heavy: heavy.map(heavyStageName),
  })
  process.stdout.write(`${line}\n`)
  return workers
}

/** macOS のカーネルが保つ空きの割合。macOS 以外と、読めなかったときは `unread`。 */
function readMemoryLevel(): MemoryReading {
  if (process.platform !== "darwin") {
    return { kind: "unread" }
  }
  try {
    const output = execFileSync("sysctl", ["-n", "kern.memorystatus_level"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    })
    return parseMemoryReading(output, totalmem())
  } catch {
    return { kind: "unread" }
  }
}

function heavyStageName(stage: Stage): "test" | "test:e2e" {
  return stage.name === "test:e2e" ? "test:e2e" : "test"
}
