// 夜間のクラウドに渡すタスクをチェーンに組み、並びと見送りを出す。手順の正典は docs/workflow/night-cloud.md「夜の引き渡し」。
// `--write` を付けたときだけ、並び（plan.json）とタスクの全文（<ID>.md）を入れたブランチ night/<日付> を作る。
// push と着手の登録は行わず、打つコマンドを出力する。

import { execFileSync } from "node:child_process"
import { basename } from "node:path"
import process from "node:process"
import { parseArgs } from "node:util"

import { partition } from "remeda"

import { userHomeDir } from "../../src/server/adapter/tsukumo-home.ts"
import { positiveIntegerArgument } from "../shared/positive-integer-argument.ts"
import { PRIMARY_BRANCH } from "./lib/changed-path-repository.ts"
import { planNightChains, type NightCandidate, type NightChainPlan } from "./lib/night-chain.ts"
import { writeHandoffBranch } from "./lib/night-handoff-branch.ts"
import type { NightPlan } from "./lib/night-plan.ts"
import { hideHomeDirectory, readNamedPaths, readNightTaskRows } from "./lib/night-task-text.ts"

const HELP = `夜間のクラウドに渡すタスクをチェーンに組む。

  node scripts/dev/night-handoff.ts [--write [--force]] [--exclude <ID,…>] [--date <YYYY-MM-DD>]
      [--tasks <件数>] [--chains <本数>] [--chain-length <件数>]

  --write         ブランチ night/<日付> に書き出す（既定は並びの確認だけ）
  --force         同じ日付のブランチに違う中身があっても作り直す
  --exclude       候補から外すタスク
  --date          ブランチの日付（既定は今日）
  --tasks         合計の上限（既定 3）
  --chains        チェーンの上限（既定 2）
  --chain-length  1チェーンの上限（既定 2）`

const FIRST_CHAIN_LETTER = "a"

const { values } = parseArgs({
  args: process.argv.slice(2),
  strict: true,
  options: {
    write: { type: "boolean", default: false },
    force: { type: "boolean", default: false },
    exclude: { type: "string", default: "" },
    date: { type: "string" },
    tasks: { type: "string", default: "3" },
    chains: { type: "string", default: "2" },
    "chain-length": { type: "string", default: "2" },
    help: { type: "boolean", default: false },
  },
})

if (values.help) {
  process.stdout.write(`${HELP}\n`)
} else {
  handOff()
}

function handOff(): void {
  const root = runGit(process.cwd(), ["rev-parse", "--show-toplevel"])
  const date = Temporal.PlainDate.from(values.date ?? Temporal.Now.plainDateISO()).toString()
  const excluded = new Set(values.exclude.split(",").map((id) => id.trim()))

  const tasks = readNightTaskRows(runTw(root, ["status"]), basename(root))
    .filter(({ id }) => !excluded.has(id))
    .map((row) => ({ row, body: runTw(root, ["show", row.id]) }))
  const plan = planNightChains(
    tasks.map(({ row, body }): NightCandidate => ({ ...row, paths: readNamedPaths(body) })),
    {
      tasks: positiveIntegerArgument.parse(values.tasks),
      chains: positiveIntegerArgument.parse(values.chains),
      chainLength: positiveIntegerArgument.parse(values["chain-length"]),
    },
  )
  print(formatPlan(plan, date))
  if (plan.chains.length === 0) {
    print("渡せるタスクが無い。")
    return
  }
  if (!values.write) {
    print("--write を付けると、この並びを書き出す。")
    return
  }

  const selected = new Set(plan.chains.flat().map(({ id }) => id))
  const branch = `night/${date}`
  const result = writeHandoffBranch(root, {
    branch,
    message: `${date} の夜間の引き渡し`,
    overwrite: values.force,
    files: [
      { name: "plan.json", content: planFile(plan, date, root) },
      ...tasks
        .filter(({ row }) => selected.has(row.id))
        .map(({ row, body }) => ({ name: `${row.id}.md`, content: body })),
    ].map(({ name, content }) => ({ name, content: hideHomeDirectory(content, userHomeDir()) })),
  })
  if (result === "differs") {
    process.stderr.write(`${branch} に違う中身がある。作り直すなら --force を付ける。\n`)
    process.exitCode = 1
    return
  }
  print(
    result === "written" ? `${branch} に書き出した。` : `${branch} は同じ中身なので書き換えない。`,
  )
  print(formatCommands(plan, date, branch))
}

function planFile(plan: NightChainPlan, date: string, root: string): string {
  const base = runGit(root, ["rev-parse", PRIMARY_BRANCH])
  const chains = plan.chains.map((chain, index) => ({
    branch: chainBranch(date, index),
    tasks: chain.map(({ id, summary, waitsFor }) => ({
      id,
      summary,
      ...(waitsFor.length === 0 ? {} : { waitsFor: [...waitsFor] }),
    })),
  }))
  return `${JSON.stringify({ date, base, chains } satisfies NightPlan, undefined, 2)}\n`
}

function formatPlan({ chains, skipped }: NightChainPlan, date: string): string {
  return [
    ...chains.flatMap((chain, index) =>
      chain.map(({ id, summary }) => `CHAIN\t${chainBranch(date, index)}\t${id}\t${summary}`),
    ),
    ...skipped.map(({ id, reason }) => `SKIPPED\t${id}\t${reason}`),
  ].join("\n")
}

function formatCommands({ chains }: NightChainPlan, date: string, branch: string): string {
  const [waiting, claimable] = partition(chains.flat(), ({ waitsFor }) => waitsFor.length > 0)
  return [
    "",
    "次のコマンドを順に打つ。着手が TAKEN・NOT_READY なら、そのタスクを --exclude に加えて --write --force で作り直す。",
    ...claimable.map(({ id }) => `  tw claim ${id}`),
    ...(waiting.length === 0
      ? []
      : [
          `ほかのタスクを待つ ${waiting.map(({ id }) => id).join("・")} は、朝、待つ相手が ${PRIMARY_BRANCH} に入ったあとに着手する。`,
        ]),
    `push すると、Issue に載らない「やること」「完了条件」を含むタスクの全文が公開される。`,
    `  git push origin ${PRIMARY_BRANCH} ${branch}`,
    "チェーンごとにスレッドを1つ起動し、次の文を渡す。",
    ...chains.map(
      (_, index) =>
        `  docs/workflow/night-cloud.md の「スレッドの指示」に従う。担当は ${chainBranch(date, index)}、引き渡しは ${branch}。`,
    ),
  ].join("\n")
}

function chainBranch(date: string, index: number): string {
  const letter = String.fromCodePoint((FIRST_CHAIN_LETTER.codePointAt(0) ?? 0) + index)
  return `claude/night-${date}-${letter}`
}

function runGit(cwd: string, args: readonly string[]): string {
  return execFileSync("git", [...args], { cwd, encoding: "utf8" }).trim()
}

function runTw(cwd: string, args: readonly string[]): string {
  return execFileSync("tw", [...args], { cwd, encoding: "utf8" })
}

function print(text: string): void {
  process.stdout.write(`${text}\n`)
}
