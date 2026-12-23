// `pnpm run check` の入口。`test:e2e` は変えたファイルから選んだ E2E のファイルだけを流し
// （選び方は `selectE2eFiles`）、何を選んだかを1行で出す。
// 段を起こす前に自分の優先度を下げ、子へ継承させる。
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

import process from "node:process"
import { parseArgs } from "node:util"

import { REPOSITORY_ROOT as ROOT } from "../shared/repository-root.ts"
import { sweepAbandonedWorktrees } from "./lib/abandoned-worktree.ts"
import { collectChangedPaths, PRIMARY_BRANCH } from "./lib/changed-path-repository.ts"
import { describeFailedStages } from "./lib/check-failure.ts"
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
import type { BufferedResult } from "./lib/check-stage-control.ts"
import { preventSleepUntilExit, runConcurrently } from "./lib/check-stage-run.ts"
import { e2eStage, FULL_STAGE_NAMES, planStages, type Stage } from "./lib/check-stage.ts"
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
import { lowerVerificationPriority } from "./lib/verification-priority.ts"

const CHECK_USAGE = `使い方:
  node scripts/dev/check.ts         # 変えたファイルから選んだ E2E だけ
  node scripts/dev/check.ts --full  # 7フェーズすべて、E2E は全件
`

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
const stageResults = activeStages.length > 0 ? await runConcurrently(ROOT, activeStages) : []
for (const result of stageResults) {
  process.stdout.write(result.output)
}
for (const line of describeFailedStages(stageResults)) {
  process.stdout.write(`${line}\n`)
}
const failedStage = stageResults.find((result) => result.status !== 0 && !result.stopped)
if (failedStage !== undefined) {
  process.exitCode = failedStage.status
}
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
