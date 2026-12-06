// 語彙の規則の条件ごとに、架空の題材でレポートとセリフを書かせ、本番の判定と計測の関数で数値を出す。
// 標準出力には数値の表だけを出す。書かせた文面は <out>/runs/ に1件1ファイル、同じ題材の条件ごとの対比は <out>/contrast.md にだけ書く。
// --out がリポジトリの中なら書かずに終わる。題材は架空のもの（TRIAL_TOPICS）だけで、実物の会話は渡さない。
// 書き終えた出力は、モデルと system が同じなら書き手を起こさない（失敗した出力と、規則の文面を変えた条件だけを書き直させる）。
//
// 使い方:
//   node scripts/dev/vocabulary-trial.ts --out /tmp/vocabulary-trial [--limit <件数>] [--rule <規則のファイル>] [--model <名>]
//   node scripts/dev/vocabulary-trial.ts --out /tmp/vocabulary-trial --summarize
// --limit は書き手を起こすジョブの数の上限。--rule は語彙の規則をファイルの文面に差し替えた条件 custom を足す。--model の既定は claude-fable-5-2。
// --summarize は書き手を起こさず、<out>/runs/ の保存済みの出力を今の語彙プロファイルで測り直す。

import { createHash } from "node:crypto"
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import process from "node:process"
import { parseArgs } from "node:util"

import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { bundledFilePath } from "../../src/server/adapter/bundled-path.ts"
import {
  type CharacterPack,
  DEFAULT_CHARACTER_DIR_RELATIVE_PATH,
  readCharacterPack,
} from "../../src/server/character-pack/adapter/character-pack.ts"
import { parseCharacterPackName } from "../../src/shared/character-pack/character-pack-name.ts"
import { REPOSITORY_ROOT } from "../shared/repository-root.ts"
import { isInsideRepository } from "./lib/diary-write-trial.ts"
import { askPlainClaude, runWriterPool } from "./lib/plain-claude-writer.ts"
import { TRIAL_TOPICS } from "./lib/vocabulary-trial-topic.ts"
import {
  measureTrialRun,
  parseTrialRun,
  reportTrialSystem,
  speechTrialSystem,
  summarizeTrial,
  TRIAL_TARGETS,
  trialContrastMarkdown,
  trialSummaryLines,
  type TrialCondition,
  type TrialRun,
  type TrialTarget,
  type TrialTopic,
} from "./lib/vocabulary-trial.ts"

const DEFAULT_MODEL = "claude-fable-5-2"
const CONCURRENCY = 4
const ERROR_CHARS = 200

const USAGE =
  "使い方: node scripts/dev/vocabulary-trial.ts --out <リポジトリの外のディレクトリ> [--limit <件数>] [--rule <規則のファイル>] [--model <名>] [--summarize]\n"

type TrialJob = {
  readonly id: string
  readonly target: TrialTarget
  readonly condition: TrialCondition["id"]
  readonly topic: TrialTopic
  readonly system: string
}

async function main(argv: readonly string[]): Promise<number> {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      out: { type: "string" },
      limit: { type: "string" },
      rule: { type: "string" },
      model: { type: "string" },
      summarize: { type: "boolean", default: false },
    },
  })
  const limit = Number(values.limit ?? Number.POSITIVE_INFINITY)
  if (values.out === undefined || !(limit > 0)) {
    process.stderr.write(USAGE)
    return 2
  }
  const out = path.resolve(values.out)
  if (isInsideRepository(out, REPOSITORY_ROOT)) {
    process.stderr.write("--out はリポジトリの外を指す。書かずに終わる\n")
    return 2
  }
  const runsDir = path.join(out, "runs")
  if (values.summarize) {
    return summarize(out, runsDir)
  }

  const { persona } = bundledDefaultPack()
  if (persona === undefined) {
    process.stderr.write("同梱の既定のキャラクターパックに persona.md が無い\n")
    return 2
  }
  const conditions: readonly TrialCondition[] = [
    { id: "none" },
    { id: "production" },
    ...(values.rule === undefined
      ? []
      : [{ id: "custom", rule: readFileSync(values.rule, "utf8") } as const]),
  ]
  const model = values.model ?? DEFAULT_MODEL
  const pending = trialJobs(conditions, persona)
    .filter((job) => !isWritten(runsDir, job, model))
    .slice(0, limit)
  mkdirSync(runsDir, { recursive: true })
  const failure = await runWriterPool(pending, CONCURRENCY, (job) => writeJob(runsDir, job, model))
  if (failure !== "") {
    process.stderr.write(`止めた: ${failure}\n`)
    return 1
  }
  return summarize(out, runsDir)
}

function bundledDefaultPack(): CharacterPack {
  const dir = bundledFilePath(...DEFAULT_CHARACTER_DIR_RELATIVE_PATH)
  const name = parseCharacterPackName(path.basename(dir))
  if (name === undefined) {
    throw new Error(`同梱の既定のパックの名前が不正: ${path.basename(dir)}`)
  }
  return readCharacterPack(dir, name)
}

function trialJobs(conditions: readonly TrialCondition[], persona: string): readonly TrialJob[] {
  return TRIAL_TARGETS.flatMap((target) =>
    conditions.flatMap((condition) => {
      const system =
        target === "report" ? reportTrialSystem(condition) : speechTrialSystem(condition, persona)
      return TRIAL_TOPICS.map((topic) => ({
        id: `${target}-${condition.id}-${topic.id}-${topic.material}`,
        target,
        condition: condition.id,
        topic,
        system,
      }))
    }),
  )
}

function isWritten(runsDir: string, job: TrialJob, model: string): boolean {
  const file = runFile(runsDir, job.id)
  if (!existsSync(file)) {
    return false
  }
  const run = readRun(file)
  return (
    run.output.kind === "written" &&
    run.model === model &&
    run.systemDigest === digestOf(job.system)
  )
}

/** 書き手の例外は failed として残し、ほかのジョブを止めない。一時ファイルから rename して、途中で止まっても壊れた1件を残さない。 */
async function writeJob(runsDir: string, job: TrialJob, model: string): Promise<void> {
  const startedAt = performance.now()
  const output = await writerOutput(model, job.system, job.topic.requests[job.target])
  const run: TrialRun = {
    target: job.target,
    condition: job.condition,
    topic: job.topic.id,
    material: job.topic.material,
    model,
    systemDigest: digestOf(job.system),
    seconds: Math.round((performance.now() - startedAt) / 1000),
    output,
  }
  const file = runFile(runsDir, job.id)
  writeFileSync(`${file}.tmp`, `${JSON.stringify(run, undefined, 1)}\n`)
  renameSync(`${file}.tmp`, file)
  process.stderr.write(
    `${job.id}\t${measureTrialRun(run).verdicts.join(" ")}\t${String(run.seconds)}秒\n`,
  )
}

async function writerOutput(
  model: string,
  system: string,
  request: string,
): Promise<TrialRun["output"]> {
  try {
    return { kind: "written", text: await askPlainClaude({ model }, system, request) }
  } catch (error) {
    return { kind: "failed", error: errorMessage(error).slice(0, ERROR_CHARS) }
  }
}

function summarize(out: string, runsDir: string): number {
  const files = existsSync(runsDir)
    ? readdirSync(runsDir)
        .filter((name) => name.endsWith(".json"))
        .toSorted()
    : []
  if (files.length === 0) {
    process.stderr.write(`${runsDir} に保存済みの出力が無い\n`)
    return 1
  }
  const measures = files.map((name) => measureTrialRun(readRun(path.join(runsDir, name))))
  writeFileSync(path.join(out, "contrast.md"), trialContrastMarkdown(measures))
  process.stdout.write(`${trialSummaryLines(summarizeTrial(measures)).join("\n")}\n`)
  return 0
}

function readRun(file: string): TrialRun {
  const raw: unknown = JSON.parse(readFileSync(file, "utf8"))
  return parseTrialRun(raw, file)
}

function runFile(runsDir: string, id: string): string {
  return path.join(runsDir, `${id}.json`)
}

function digestOf(system: string): string {
  return createHash("sha256").update(system).digest("hex").slice(0, 16)
}

process.exitCode = await main(process.argv.slice(2))
