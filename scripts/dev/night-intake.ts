// 夜間のクラウドが push したチェーンと PR を読み、朝に取り込む順・完了を登録するタスク・計画と違う点を出す。
// 手順の正典は docs/workflow/night-cloud.md「朝の取り込み」。読み取りだけを行い、fetch も取り込みもしない。

import { execFileSync, spawnSync } from "node:child_process"
import process from "node:process"
import { parseArgs } from "node:util"

import { sortBy } from "remeda"
import { z } from "zod"

import { parseJsonWith } from "../../src/shared/utils/parse-json.ts"
import { queryGit } from "../shared/git-query.ts"
import { PRIMARY_BRANCH } from "./lib/changed-path-repository.ts"
import {
  chainBranchNumber,
  orderNightTakes,
  readNightChain,
  type NightBranch,
  type NightChainReading,
  type NightCommit,
} from "./lib/night-intake-order.ts"
import { nightPlanSchema, type NightPlan } from "./lib/night-plan.ts"

const HELP = `夜間のチェーンを、朝に取り込む順に並べる。先に git fetch origin --prune を打つ。

  node scripts/dev/night-intake.ts [--date <YYYY-MM-DD>]

  --date  引き渡しの日付（既定は、いちばん新しい origin/night/<日付>）

出力はタブ区切り。
  TAKE     ID  ブランチ  コミット  コンフリクトするファイル（無ければ -）  題（PR が下書きか承認待ちのチェーンは出さない）
  PR       ブランチ  番号  状態（下書き・承認待ち・マージ済み・閉じた）
  CLOSE    ID  ブランチ（取り込み済みで、完了の登録がまだ。取り込まれた順）
  STOPPED  ID  ブランチ  コミット（理由は git show で読む）
  LANDED   ID  ブランチ（取り込みと完了の登録が済んだもの）
  PROBLEM  ブランチ（無ければ -）  計画と違う点`

const REMOTE_PREFIX = "refs/remotes/origin/"
const HANDOFF_PREFIX = `${REMOTE_PREFIX}night/`
const REMOTE_PRIMARY = `${REMOTE_PREFIX}${PRIMARY_BRANCH}`
const STOPPED_SUFFIX = "-stopped"
/** 既定の30件では、古い PR が一覧から落ちる。 */
const PULL_REQUEST_LIMIT = "200"
const FIELD_SEPARATOR = "\u001F"
const NUL = "\0"

const pullRequestsSchema = z.array(
  z.object({
    number: z.number(),
    state: z.enum(["OPEN", "CLOSED", "MERGED"]),
    isDraft: z.boolean(),
    headRefName: z.string(),
  }),
)

type PullRequest = z.infer<typeof pullRequestsSchema>[number]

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
  const references = readLines(root, ["for-each-ref", "--format=%(refname)", REMOTE_PREFIX])
  const primaries = [
    PRIMARY_BRANCH,
    ...(references.includes(REMOTE_PRIMARY) ? [REMOTE_PRIMARY] : []),
  ]
  // 「Rebase and merge」はハッシュが変わるので、取り込み済みは件名の ID で判定する。並びは取り込まれた順。
  const landedIds = new Set(
    readLines(root, [
      "log",
      "--reverse",
      "--topo-order",
      "--format=%s",
      ...primaries,
      `^${plan.base}`,
    ]).map((subject) => subject.split(":", 1)[0] ?? ""),
  )
  const pullRequests = readPullRequests(root)
  const chains = plan.chains.map((chain) => {
    const branch = readBranch(root, references, chain.branch, plan.base, primaries)
    return {
      ...chain,
      latest: branch.name,
      reading: readNightChain(chain, branch.content, landedIds),
      pullRequests: sortBy(
        (pullRequests ?? []).filter(
          ({ headRefName }) => chainBranchNumber(chain.branch, headRefName) !== undefined,
        ),
        ({ number }) => number,
      ),
    }
  })

  const summaries = new Map(plan.chains.flatMap(({ tasks }) => tasks.map((t) => [t.id, t.summary])))
  const takes = orderNightTakes(
    chains
      .filter((chain) => !chain.pullRequests.some(({ state }) => state === "OPEN"))
      .map(({ latest, reading }) =>
        predictConflicts(root, reading.takes).map((take) => ({ ...take, branch: latest })),
      ),
  )
  const openIds = readOpenTaskIds(root)
  const branchOf = new Map(
    chains.flatMap(({ latest, reading }) => reading.landed.map((id) => [id, latest])),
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
    ...chains.flatMap((chain) =>
      chain.pullRequests.map((pullRequest) => [
        "PR",
        pullRequest.headRefName,
        String(pullRequest.number),
        pullRequestState(pullRequest),
      ]),
    ),
    ...[...landedIds].flatMap((id) => {
      const branch = branchOf.get(id)
      return branch !== undefined && openIds.has(id) ? [["CLOSE", id, branch]] : []
    }),
    ...chains.flatMap(({ latest, reading }) => [
      ...reading.stopped.map(({ id, sha }) => ["STOPPED", id, latest, sha]),
      ...reading.landed.filter((id) => !openIds.has(id)).map((id) => ["LANDED", id, latest]),
      ...reading.problems.map((problem) => ["PROBLEM", latest, problem]),
    ]),
    ...(pullRequests === undefined
      ? [["PROBLEM", "-", "gh pr list が失敗し、PR の状態を読めない"]]
      : []),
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

/** チェーンのうち番号のいちばん大きいブランチと、`-stopped` のブランチを読む。`name` は行に出すブランチ。 */
function readBranch(
  root: string,
  references: readonly string[],
  chainBranch: string,
  base: string,
  primaries: readonly string[],
): { readonly name: string; readonly content?: NightBranch } {
  const numbered = references.flatMap((reference) => {
    const name = reference.slice(REMOTE_PREFIX.length)
    const number = chainBranchNumber(chainBranch, name)
    return number === undefined ? [] : [{ name, number }]
  })
  const latest = sortBy(numbered, ({ number }) => number).at(-1)?.name
  const stopped = `${chainBranch}${STOPPED_SUFFIX}`
  const hasStopped = references.includes(`${REMOTE_PREFIX}${stopped}`)
  const name = latest ?? (hasStopped ? stopped : undefined)
  if (name === undefined) return { name: chainBranch }

  const commits = (branch: string) =>
    readCommits(root, `${REMOTE_PREFIX}${branch}`, base, primaries)
  return {
    name,
    content: {
      startsAtBase:
        queryGit(root, ["merge-base", base, `${REMOTE_PREFIX}${name}`])?.trim() === base,
      commits: latest === undefined ? [] : commits(latest),
      ...(hasStopped ? { stoppedCommits: commits(stopped) } : {}),
    },
  }
}

/** 基点より後で、主ブランチ（手元と origin）のどちらにも無いコミットを古い順に読む。 */
function readCommits(
  root: string,
  reference: string,
  base: string,
  primaries: readonly string[],
): NightCommit[] {
  const format = ["%H", "%s", "%(trailers:key=Night-Status,valueonly,separator=%x2C)"].join("%x1F")
  return readLines(root, [
    "log",
    "--reverse",
    "--topo-order",
    `--format=${format}`,
    reference,
    `^${base}`,
    ...primaries.map((primary) => `^${primary}`),
  ]).map((line) => {
    const [sha = "", subject = "", status = ""] = line.split(FIELD_SEPARATOR)
    return { sha, subject, status }
  })
}

/** `gh` が失敗するか、形が違えば undefined。 */
function readPullRequests(root: string): readonly PullRequest[] | undefined {
  const { status, stdout } = spawnSync(
    "gh",
    [
      "pr",
      "list",
      "--state",
      "all",
      "--limit",
      PULL_REQUEST_LIMIT,
      "--json",
      "number,state,isDraft,headRefName",
    ],
    { cwd: root, encoding: "utf8" },
  )
  return status === 0 ? parseJsonWith(pullRequestsSchema, stdout) : undefined
}

function pullRequestState({ state, isDraft }: PullRequest): string {
  if (state === "MERGED") return "マージ済み"
  if (state === "CLOSED") return "閉じた"
  return isDraft ? "下書き" : "承認待ち"
}

/** 完了も取りやめもしていないタスクの ID。`tw status` は閉じたタスクの行を出さない。 */
function readOpenTaskIds(root: string): ReadonlySet<string> {
  const status = execFileSync("tw", ["status"], { cwd: root, encoding: "utf8" })
  return new Set(status.split("\n").map((line) => line.split("\t", 1)[0] ?? ""))
}

/** いまの `main` に古い順に載せたときの、コミットごとのコンフリクト。前のコミットを載せた結果の上で判定する。 */
function predictConflicts(root: string, takes: NightChainReading["takes"]) {
  let onto: string = PRIMARY_BRANCH
  return takes.map((take) => {
    const merged = mergeOnto(root, onto, take.sha)
    onto = commitTree(root, merged.tree)
    return { ...take, conflicts: merged.conflicts }
  })
}

// git 2.43 の merge-tree はツリーを受け付けないので、参照を持たないコミットに包んで渡す。
// 身元は、git の設定が無い環境でも commit-tree が通るように指定する。
function commitTree(root: string, tree: string): string {
  return readGit(root, [
    "-c",
    "user.name=night-intake",
    "-c",
    "user.email=night-intake@localhost",
    "commit-tree",
    tree,
    "-m",
    "night-intake: 判定用の載せ先",
  ]).trim()
}

function mergeOnto(
  root: string,
  onto: string,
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
      onto,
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
