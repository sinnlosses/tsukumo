// `pnpm run check` の入口。`test:e2e` は変えたファイルから選んだ E2E のファイルだけを流し
// （選び方は `selectE2eFiles`）、何を選んだかを1行で出す。
// 型のプログラムを読む `typecheck`・`lint` の組と重いフェーズ（単体・E2E）は、検証の錠を1回占有してから起こし、
// 作業ツリーをまたいで同時に1本だけにする。
// 錠の中では組をこの順に直列に走らせ、組が全部決まってから重いフェーズを同時に起こす。ほかのフェーズは錠を待たずに同時に起こす。
// 重いフェーズの worker の数は、最初の重いフェーズを起こす直前に macOS の空きメモリの割合を1回読んで決め、1行出す。
// 空きで決めるのは E2E の数で、単体は CPU からの数。
// 段を起こす前に自分の優先度を下げ、子へ継承させる。
// フェーズが落ちたら止めるのは走っている重いフェーズだけで、軽いフェーズは最後まで走らせる。
// 出力はフェーズごとに溜め、全フェーズが終わってからフェーズの順に出し、落ちたフェーズは最後の行で名指しする。
// そのあとに、計画のフェーズごとの `STAGE<TAB><フェーズ名><TAB><値>` の行をフェーズの順に出す（`tw verify` が読む）。
// 最後に、E2E の期待値の差分行数を `STAGE<TAB>expected-diff<TAB><行数>` の1行で出す（マージベースが引けなければ出さない）。
//
// 変えたファイルが `docs/`・`.tw/` の Markdown と直下の `README.md`・`AGENTS.md` だけのときは、
// `--full` の有無に関わらず `format:check`・`token-limit` と文書の検査（`DOCUMENT_CHECK_TEST_PATHS`）だけを打つ。
//
// フェーズを組む前に、submodule が記録の版とずれていれば `git submodule update --init` で揃える。
// macOS ではフェーズを起こす前に、自分が終わるまでスリープを止める `caffeinate` を1つ起こす。
//
// 同じ木での打ち直しは、根の `.check-record.json` の記録から、前回通ったフェーズを1回だけ飛ばし、
// E2E は前回落ちたファイルだけを流す（判定は `planRerun`）。
// 前回落ちて今回通ったテストは、根の `flaky-ledger.jsonl` に1件1行で足す。
// `--max-failures` が発火したフェーズは、STAGE 行の次に `STAGE<TAB><フェーズ名><TAB>bailed` の行を出す。
//
// 使い方:
//   node scripts/dev/check.ts         # 変えたファイルを見て、E2E を選び、文書だけなら文書の検査だけにする
//   node scripts/dev/check.ts --full  # 文書だけの変更でなければ、7フェーズすべてを、E2E は全件で走らせる
//                                 # （変えたファイルを集められないときも7フェーズすべて）

import { type ChildProcess, execFileSync, spawn } from "node:child_process"
import { readFileSync, rmSync } from "node:fs"
import { availableParallelism, tmpdir, totalmem } from "node:os"
import { join } from "node:path"
import process from "node:process"
import { parseArgs } from "node:util"

import { once, sortBy, zip } from "remeda"

import { REPOSITORY_ROOT as ROOT } from "../shared/repository-root.ts"
import { sweepAbandonedWorktrees } from "./lib/abandoned-worktree.ts"
import { collectChangedPaths, PRIMARY_BRANCH } from "./lib/changed-path-repository.ts"
import {
  describeFailedStages,
  type FailedFiles,
  parseFailedFiles,
  parseFailedTests,
  parseLintRuleCounts,
  parsePassedTests,
  parseSelectedTestCount,
  pickStagesToStop,
  type StageOutcome,
  type TestRunner,
} from "./lib/check-failure.ts"
import {
  appendFlakyLedger,
  readCheckRecord,
  removeCheckRecord,
  worktreeTree,
  writeCheckRecord,
} from "./lib/check-record-repository.ts"
import {
  findFlakyTests,
  formatLedgerLine,
  isBailed,
  nextRecord,
  planRerun,
  type StageRunResult,
} from "./lib/check-record.ts"
import {
  e2eStage,
  FULL_STAGE_NAMES,
  groupStagesByLock,
  type LockedStages,
  planStages,
  type Stage,
} from "./lib/check-stage.ts"
import { E2E_FULL_ENVIRONMENT } from "./lib/e2e-full-guard.ts"
import { planE2eRun } from "./lib/e2e-selection-repository.ts"
import { readExpectedDiffLines } from "./lib/expected-diff-repository.ts"
import { formatExpectedDiffLine } from "./lib/expected-diff.ts"
import {
  formatStageLines,
  type NamedVerdict,
  ranStageVerdict,
  withDroppedStages,
} from "./lib/stage-verdict.ts"
import { alignSubmodules } from "./lib/submodule-drift.ts"
import {
  DEFAULT_EXCLUSION_OPTIONS,
  runInSeries,
  runWavesExclusively,
  verificationLockDirectory,
} from "./lib/verification-lock.ts"
import { lowerVerificationPriority } from "./lib/verification-priority.ts"
import {
  decideHeavyWorkers,
  type HeavyWorkers,
  type MemoryReading,
  parseMemoryReading,
} from "./lib/worker-budget.ts"

const CHECK_USAGE = `使い方:
  node scripts/dev/check.ts         # 変えたファイルから選んだ E2E だけ
  node scripts/dev/check.ts --full  # 7フェーズすべて、E2E は全件
`

const NO_FAILED_FILES = { files: [], failedTestCount: 0 } as const satisfies FailedFiles

const forceFull = readForceFull(process.argv.slice(2))

alignSubmodulesOrExit()

const changedPaths = await collectPathsForPlan()
const stagePlan = planStages(changedPaths, chooseE2eStages, forceFull)
if (stagePlan.notice !== "") {
  process.stdout.write(`${stagePlan.notice}\n`)
}
const tree = worktreeTree(ROOT)
const previousRecord = readCheckRecord(ROOT)
const rerunPlan = planRerun(stagePlan.stages, previousRecord, tree)
for (const notice of rerunPlan.notices) {
  process.stdout.write(`${notice}\n`)
}
const activeStages = rerunPlan.stages.flatMap((entry) =>
  entry.kind === "skip" ? [] : [entry.kind === "narrowed" ? entry.run : entry.planned],
)

lowerVerificationPriority()
preventSleepUntilExit()
const stageResults = activeStages.length > 0 ? await runConcurrently(activeStages) : []
saveRecord(stageResults)
const bailedStages = stageResults.filter((result) => isBailed(result)).map((result) => result.name)
for (const line of formatStageLines(stageVerdicts(stageResults), bailedStages)) {
  process.stdout.write(`${line}\n`)
}
const expectedDiffLines = readExpectedDiffLines(ROOT, PRIMARY_BRANCH)
if (expectedDiffLines !== undefined) {
  process.stdout.write(`${formatExpectedDiffLine(expectedDiffLines)}\n`)
}
sweepAbandonedWorktreesQuietly()

/** 検査の結果を変えないよう、掃除の失敗は1行出すだけにする。 */
function sweepAbandonedWorktreesQuietly(): void {
  try {
    const removed = sweepAbandonedWorktrees(ROOT)
    if (removed > 0) {
      process.stdout.write(`放っておかれた一時の作業ツリーを ${removed} 本消した\n`)
    }
  } catch (error) {
    process.stdout.write(`一時の作業ツリーの掃除に失敗した: ${String(error)}\n`)
  }
}

/** 全フェーズの順に4値を決める。飛ばしたフェーズ・計画で落としたフェーズは走っていないので `unobserved`。 */
function stageVerdicts(results: readonly BufferedResult[]): readonly NamedVerdict[] {
  const planned = rerunPlan.stages.map((entry): NamedVerdict => {
    const name = entry.planned.name
    const result = results.find((candidate) => candidate.name === name)
    return {
      name,
      verdict:
        entry.kind === "skip" || result === undefined ? "unobserved" : ranStageVerdict(result),
    }
  })
  return withDroppedStages(FULL_STAGE_NAMES, planned)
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

/** `caffeinate -w` は自分の終了を待つので、`unref` しないと自分も終われない。 */
function preventSleepUntilExit(): void {
  if (process.platform !== "darwin") {
    return
  }
  const keeper = spawn("caffeinate", ["-i", "-s", "-w", String(process.pid)], { stdio: "ignore" })
  keeper.on("error", (error) => {
    process.stdout.write(`スリープを止められなかった: ${String(error)}\n`)
  })
  keeper.unref()
}

/** 走らせている間に木が変わっていたら、記録を書かずに古い記録を消す。 */
function saveRecord(results: readonly StageRunResult[]): void {
  if (tree === "") {
    return
  }
  if (worktreeTree(ROOT) !== tree) {
    removeCheckRecord(ROOT)
    return
  }
  const now = Temporal.Now.instant()
  appendFlakyLedger(
    ROOT,
    findFlakyTests(previousRecord, tree, rerunPlan.stages, results).map((flaky) =>
      formatLedgerLine(flaky, tree, now),
    ),
  )
  writeCheckRecord(ROOT, nextRecord(previousRecord, tree, rerunPlan.stages, results))
}

/** 走らせているフェーズ。`stop` は自分が起こした子の pid だけに `SIGTERM` を送る。 */
type RunningStage = {
  readonly heavy: boolean
  readonly result: Promise<BufferedResult>
  readonly stop: () => void
}

async function runConcurrently(stages: readonly Stage[]): Promise<readonly BufferedResult[]> {
  const { locked, free } = groupStagesByLock(stages)
  const running = [...free.flatMap((group) => startInSeries(group)), ...startExclusively(locked)]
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
  const results = sortBy(settled, (result) =>
    stages.findIndex((stage) => stage.name === result.name),
  )
  for (const result of results) {
    process.stdout.write(result.output)
  }
  for (const line of describeFailedStages(results)) {
    process.stdout.write(`${line}\n`)
  }
  const failed = results.find((result) => result.status !== 0 && !result.stopped)
  if (failed !== undefined) {
    process.exitCode = failed.status
  }
  return results
}

function startInSeries(group: readonly Stage[]): readonly RunningStage[] {
  const runs = group.map((stage) => ({ stage, control: createStopControl() }))
  const results = runInSeries(
    runs.map(
      ({ stage, control }) =>
        () =>
          runBuffered(stage, control),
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
function startExclusively(locked: LockedStages): readonly RunningStage[] {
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
    verificationLockDirectory(ROOT),
    DEFAULT_EXCLUSION_OPTIONS,
    waves.map((wave) =>
      wave.map((group) =>
        group.map(({ stage, control }) => ({
          run: () =>
            stage.heavy ? runBuffered(stage, control, decideWorkers) : runBuffered(stage, control),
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

type StopControl = {
  readonly stop: () => void
  readonly isStopRequested: () => boolean
  /** 起こした子を渡す。止める依頼がすでにあれば、その場で止める。 */
  readonly attach: (child: ChildProcess) => void
}

function createStopControl(): StopControl {
  let stopRequested = false
  let running: ChildProcess | undefined
  return {
    stop: () => {
      stopRequested = true
      if (running !== undefined && running.exitCode === null) {
        running.kill("SIGTERM")
      }
    },
    isStopRequested: () => stopRequested,
    attach: (child) => {
      running = child
      if (stopRequested) {
        child.kill("SIGTERM")
      }
    },
  }
}

function lockTimedOutResult(stage: Stage, message: string): BufferedResult {
  return {
    name: stage.name,
    status: 1,
    failedTests: [],
    passedTests: [],
    failed: NO_FAILED_FILES,
    stopped: false,
    lockTimedOut: true,
    selectedTestCount: undefined,
    output: `${message}\n`,
  }
}

/** submodule のずれを記録の版へ揃えて1行出す。揃えられなければ理由と直し方を出して止める。 */
function alignSubmodulesOrExit(): void {
  const alignment = alignSubmodules(ROOT)
  if (alignment.kind === "aligned") {
    for (const move of alignment.moves) {
      process.stdout.write(`submodule のずれを揃えた: ${move.path} ${move.from} → ${move.to}\n`)
    }
  } else if (alignment.kind === "blocked") {
    process.stderr.write(`${alignment.reason}\n`)
    process.exit(1)
  }
}

/** `--full` の有無を読む。知らない引数は使い方を出して終了コード 2 で止まる（`--` は区切りなので捨てる）。 */
function readForceFull(args: readonly string[]): boolean {
  try {
    const { values } = parseArgs({
      args: args.filter((arg) => arg !== "--"),
      strict: true,
      options: { full: { type: "boolean" } },
    })
    return values.full === true
  } catch {
    process.stderr.write(CHECK_USAGE)
    return process.exit(2)
  }
}

/** 変えたファイル。`--full` で集められないときは空（7フェーズすべてを打つ）。 */
async function collectPathsForPlan(): Promise<readonly string[]> {
  try {
    return collectChangedPaths(ROOT, PRIMARY_BRANCH)
  } catch (error) {
    if (forceFull) {
      return []
    }
    throw error
  }
}

/** `test:e2e` のフェーズ（流すものが無ければ空の列）。選んだ結果の1行を出す。 */
function chooseE2eStages(): readonly Stage[] {
  const plan = planE2eRun(ROOT, changedPaths, forceFull)
  process.stdout.write(`${plan.line}\n`)
  return plan.kind === "none" ? [] : [e2eStage(plan.args)]
}

type StageReport = Pick<
  BufferedResult,
  "failedTests" | "passedTests" | "failed" | "selectedTestCount"
>

/** フェーズが書いた JSON レポートを読んで消す。無ければ空。 */
function readReport(reportPath: string, runner: TestRunner): StageReport {
  try {
    const json = readFileSync(reportPath, "utf8")
    return {
      failedTests: parseFailedTests(json, ROOT, runner),
      passedTests: parsePassedTests(json, ROOT, runner),
      failed: parseFailedFiles(json, ROOT, runner),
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

type BufferedResult = StageOutcome &
  StageRunResult & {
    readonly output: string
    readonly lockTimedOut: boolean
    /** JSON レポートを読めたフェーズの、選ばれたテストの数。 */
    readonly selectedTestCount?: number
  }

/** `decideWorkers` は重いフェーズだけに渡し、止める依頼が無いときだけ引く。 */
function runBuffered(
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
      cwd: ROOT,
      env: isE2e
        ? {
            ...process.env,
            ...E2E_FULL_ENVIRONMENT,
            PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath,
            PLAYWRIGHT_LAST_RUN_OUTPUT_FILE: join(ROOT, ".check-last-run.json"),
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
        ...readReport(reportPath, isE2e ? "playwright" : "vitest"),
        ...(stage.name === "lint" && status !== 0
          ? { lintRules: parseLintRuleCounts(output) }
          : {}),
        output,
      })
    })
  })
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
