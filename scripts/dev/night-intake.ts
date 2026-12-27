// 夜間のクラウドが push したチェーンを読み、朝に取り込む順・コンフリクトするファイル・計画と違う点を出す。
// 手順の正典は docs/workflow/night-cloud.md「朝の取り込み」。読み取りだけを行い、fetch も取り込みもしない。

import { spawnSync } from "node:child_process"
import process from "node:process"
import { parseArgs } from "node:util"

import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import { queryGit } from "../shared/git-query.ts"
import { PRIMARY_BRANCH } from "./lib/changed-path-repository.ts"
import {
  orderNightTakes,
  readNightChain,
  type NightBranch,
  type NightChainReading,
} from "./lib/night-intake-order.ts"
import { nightPlanSchema, type NightPlan } from "./lib/night-plan.ts"

const HELP = `夜間のチェーンを、朝に取り込む順に並べる。先に git fetch origin --prune を打つ。

  node scripts/dev/night-intake.ts [--date <YYYY-MM-DD>]

  --date  引き渡しの日付（既定は、いちばん新しい origin/night/<日付>）

出力はタブ区切り。
  TAKE     ID  ブランチ  コミット  コンフリクトするファイル（無ければ -）  題
  STOPPED  ID  ブランチ  コミット（理由は git show で読む）
  LANDED   ID  ブランチ（main に取り込み済み）
  PROBLEM  ブランチ  計画と違う点`

const HANDOFF_PREFIX = "refs/remotes/origin/night/"
const FIELD_SEPARATOR = "\u001F"
const NUL = "\0"

const { values } = parseArgs({
  args: process.argv.slice(2),
  strict: true,
  options: {
    date: { type: "string" },
    help: { type: "boolean", default: false },
  },
})

process.stdout.write(`${values.help ? HELP : listIntake(process.cwd(), values.date)}\n`)

function listIntake(root: string, date?: string): string {
  const plan = readPlan(root, date)
  const landedIds = new Set(
    readLines(root, ["log", "--format=%s", `${plan.base}..${PRIMARY_BRANCH}`]).map(
      (subject) => subject.split(":", 1)[0] ?? "",
    ),
  )
  const chains = plan.chains.map((chain) => ({
    ...chain,
    reading: readNightChain(chain, readBranch(root, chain.branch, plan.base), landedIds),
  }))

  const summaries = new Map(plan.chains.flatMap(({ tasks }) => tasks.map((t) => [t.id, t.summary])))
  const takes = orderNightTakes(
    chains.map(({ branch, reading }) =>
      predictConflicts(root, reading.takes).map((take) => ({ ...take, branch })),
    ),
  )
  const rows = [
    ...takes.map(({ id, branch, sha, conflicts }) => [
      "TAKE",
      id,
      branch,
      sha,
      conflicts.join(",") || "-",
      summaries.get(id) ?? "",
    ]),
    ...chains.flatMap(({ branch, reading }) => [
      ...reading.stopped.map(({ id, sha }) => ["STOPPED", id, branch, sha]),
      ...reading.landed.map((id) => ["LANDED", id, branch]),
      ...reading.problems.map((problem) => ["PROBLEM", branch, problem]),
    ]),
  ]
  return rows.map((columns) => columns.join("\t")).join("\n")
}

function readPlan(root: string, date?: string): NightPlan {
  const reference =
    date === undefined
      ? readLines(root, ["for-each-ref", "--format=%(refname)", HANDOFF_PREFIX]).toSorted().at(-1)
      : `${HANDOFF_PREFIX}${date}`
  if (reference === undefined) {
    throw new Error("引き渡しのブランチ origin/night/<日付> が無い。git fetch origin を打つ")
  }
  const plan = parseJsonWith(nightPlanSchema, readGit(root, ["show", `${reference}:plan.json`]))
  if (plan === undefined) throw new Error(`${reference} の plan.json の形が違う`)
  return plan
}

function readBranch(root: string, branch: string, base: string): NightBranch | undefined {
  const reference = `refs/remotes/origin/${branch}`
  if (queryGit(root, ["rev-parse", "--verify", "--quiet", reference]) === undefined) {
    return undefined
  }
  const format = ["%H", "%s", "%(trailers:key=Night-Status,valueonly,separator=%x2C)"].join("%x1F")
  return {
    startsAtBase: queryGit(root, ["merge-base", base, reference])?.trim() === base,
    commits: readLines(root, [
      "log",
      "--reverse",
      `--format=${format}`,
      `${base}..${reference}`,
    ]).map((line) => {
      const [sha = "", subject = "", status = ""] = line.split(FIELD_SEPARATOR)
      return { sha, subject, status }
    }),
  }
}

/** いまの `main` に古い順に載せたときの、コミットごとのコンフリクト。前のコミットを載せた結果の上で判定する。 */
function predictConflicts(root: string, takes: NightChainReading["takes"]) {
  let tree = readGit(root, ["rev-parse", `${PRIMARY_BRANCH}^{tree}`]).trim()
  return takes.map((take) => {
    const merged = mergeOnto(root, tree, take.sha)
    tree = merged.tree
    return { ...take, conflicts: merged.conflicts }
  })
}

function mergeOnto(
  root: string,
  tree: string,
  sha: string,
): { readonly tree: string; readonly conflicts: readonly string[] } {
  const { status, stdout, stderr } = spawnSync(
    "git",
    [
      "merge-tree",
      "--write-tree",
      "--name-only",
      "--no-messages",
      "-z",
      `--merge-base=${sha}^`,
      tree,
      sha,
    ],
    { cwd: root, encoding: "utf8" },
  )
  // 終了コード 1 はコンフリクトで、結果の木とファイルの一覧が出る。
  if (status !== 0 && status !== 1) throw new Error(`git merge-tree が失敗した: ${stderr}`)
  const [mergedTree = "", ...conflicts] = stdout.split(NUL).filter((field) => field !== "")
  return { tree: mergedTree, conflicts }
}

function readLines(root: string, args: readonly string[]): string[] {
  return readGit(root, args)
    .split("\n")
    .filter((line) => line !== "")
}

function readGit(root: string, args: readonly string[]): string {
  const output = queryGit(root, args)
  if (output === undefined) throw new Error(`git ${args.join(" ")} が失敗した`)
  return output
}
