// 作業ツリーを消す前の検査の結果と、そこから決まる画面の行・消さない理由・捨てる変更・一緒に消すブランチ。
// 画面に出す検査も、消す直前の検査し直しも、`worktreeChecksOf` の同じ判定を読む。

import { countBy, entries, groupBy, sortBy } from "remeda"

import type {
  InspectedSession,
  WorktreeCheck,
  WorktreeInspection,
} from "../../../shared/worktree/worktree-removal.ts"

/** `git status --porcelain` の項目1つ。`status` は2字の状態、`path` は作業ツリーの根からのパス。 */
export type UncommittedEntry = { readonly status: string; readonly path: string }

/** 読めた値か、失敗・時間切れで読めなかったか。 */
type Reading<Value> = ({ readonly kind: "read" } & Value) | { readonly kind: "unreadable" }

/** ブランチの検査。`base` は祖先だった既定のブランチの名前（`main`・`origin/main`）。 */
export type BranchInspection =
  /** `orphans` は、どのブランチにも remote にも無いコミットの件数。 */
  | { readonly kind: "detached"; readonly orphans: Reading<{ readonly count: number }> }
  | { readonly kind: "default"; readonly name: string }
  | {
      readonly kind: "merged"
      readonly name: string
      readonly base: string
      /** 本体のチェックアウトの HEAD がブランチを含むか。含まなければ `git branch -d` が断る。 */
      readonly inHead: boolean
    }
  | { readonly kind: "unmerged"; readonly name: string }
  | { readonly kind: "unreadable"; readonly name: string }

export type WorktreeGitInspection = {
  readonly defaultBranch: string
  /** `digest` は状態とパスの集まりのダイジェスト。並びと、既に並んだファイルの中身の書き足しは見ない。 */
  readonly uncommitted: Reading<{
    readonly entries: readonly UncommittedEntry[]
    readonly digest: string
  }>
  /** `ahead` は既定のブランチに無いコミットの件数、`unpushed` はそのうち origin に無い件数。origin の無いリポジトリでは無い。 */
  readonly commits: Reading<{ readonly ahead: number; readonly unpushed?: number }>
  readonly branch: BranchInspection
  /** `initialized` は初期化したサブモジュールの数、`unpushed` は remote に無いコミットのあるもの。 */
  readonly submodules: Reading<{
    readonly initialized: number
    readonly unpushed: readonly { readonly path: string; readonly count: number }[]
  }>
}

/** 検査の名前ごとの判定。`block` は消さない理由。 */
type WorktreeChecks = {
  readonly uncommitted: {
    readonly row: WorktreeCheck
    readonly block?: string
    /** 消すと失う変更の件数。 */
    readonly discarded: number
    readonly digest: string
  }
  readonly commits: { readonly row: WorktreeCheck; readonly block?: string }
  readonly branch: {
    readonly row: WorktreeCheck
    /** 作業ツリーのあとに消すブランチ。 */
    readonly deleteAfter?: string
  }
  readonly submodules: {
    readonly row: WorktreeCheck
    readonly block?: string
    readonly initialized: number
  }
}

const SUBMODULE_STATUS_LINE = /^([ +\-U])[0-9a-f]+ (.+?)(?: \(.*\))?$/u

/** `git status --porcelain -z` の出力。名前の変更・複製の項（`R`・`C`）は、次の欄の元のパスを読み飛ばす。 */
export function parseUncommittedEntries(output: string): readonly UncommittedEntry[] {
  const parsed: UncommittedEntry[] = []
  let isOriginalPath = false
  for (const field of output.split("\0")) {
    if (isOriginalPath || field === "") {
      isOriginalPath = false
      continue
    }
    const status = field.slice(0, 2)
    parsed.push({ status, path: field.slice(3) })
    isOriginalPath = /[RC]/u.test(status)
  }
  return parsed
}

/** `git submodule status --recursive` の出力から、初期化したもの（行の頭が `-` でない）のパス。 */
export function parseInitializedSubmodules(output: string): readonly string[] {
  return output.split("\n").flatMap((line) => {
    const [, mark, path] = SUBMODULE_STATUS_LINE.exec(line) ?? []
    return path === undefined || mark === "-" ? [] : [path]
  })
}

export function worktreeInspectionOf(
  git: WorktreeGitInspection,
  sessions: readonly InspectedSession[],
): WorktreeInspection {
  const checks = worktreeChecksOf(git)
  const block = blockOf(checks)
  const { discarded, digest } = checks.uncommitted
  const closing = sessions.length > 0
  return {
    checks: [
      sessionCheckOf(sessions),
      checks.uncommitted.row,
      checks.commits.row,
      checks.branch.row,
      checks.submodules.row,
    ],
    alert: block ?? discardAlertOf(discarded, closing),
    blocked: block !== undefined,
    submitLabel:
      SUBMIT_LABELS[`${closing ? "close" : "keep"}-${discarded > 0 ? "discard" : "clean"}`],
    seen: { uncommittedDigest: digest, uncommittedCount: discarded, sessions },
  }
}

export function worktreeChecksOf(git: WorktreeGitInspection): WorktreeChecks {
  return {
    uncommitted: uncommittedCheckOf(git.uncommitted),
    commits: commitsCheckOf(git),
    branch: branchCheckOf(git.branch, git.defaultBranch),
    submodules: submodulesCheckOf(git.submodules),
  }
}

/** 消さない理由。無ければ undefined。 */
export function blockOf(checks: WorktreeChecks): string | undefined {
  return checks.uncommitted.block ?? checks.commits.block ?? checks.submodules.block
}

const SUBMIT_LABELS = {
  "close-discard": "セッションを閉じ、変更を捨てて削除",
  "close-clean": "セッションを閉じて削除",
  "keep-discard": "変更を捨てて削除",
  "keep-clean": "削除",
} as const satisfies Record<`${"close" | "keep"}-${"discard" | "clean"}`, string>

/** 未コミットの内訳に名前を出すディレクトリの数。 */
const BREAKDOWN_LIMIT = 3

const ROOT_GROUP = "直下"

function discardAlertOf(discarded: number, closing: boolean): string | undefined {
  if (discarded === 0) {
    return undefined
  }
  const rescue = closing
    ? "残すなら先にそのセッションでコミットする。"
    : "残すなら先にコミットする。"
  return `未コミットの変更 ${String(discarded)} ファイルは戻せない。${rescue}`
}

function sessionCheckOf(sessions: readonly InspectedSession[]): WorktreeCheck {
  const label = "セッション"
  if (sessions.length === 0) {
    return { mark: "ok", label, detail: "なし" }
  }
  const counts = countBy(sessions, ({ status }) => status)
  const active = [
    ...(counts.working === undefined ? [] : [`作業中 ${String(counts.working)}`]),
    ...(counts["awaiting-answer"] === undefined
      ? []
      : [`答え待ち ${String(counts["awaiting-answer"])}`]),
  ]
  const breakdown = active.length === 0 ? "" : `（${active.join("・")}）`
  return {
    mark: "warn",
    label,
    detail: `${String(sessions.length)} 件${breakdown} → 先に閉じる`,
  }
}

function uncommittedCheckOf(
  reading: WorktreeGitInspection["uncommitted"],
): WorktreeChecks["uncommitted"] {
  const label = "未コミットの変更"
  if (reading.kind === "unreadable") {
    return {
      row: { mark: "ng", label, detail: "読めなかった → 消さない" },
      block: "未コミットの変更を読めなかったので消さない",
      discarded: 0,
      digest: "",
    }
  }
  const discarded = reading.entries.length
  return {
    row:
      discarded === 0
        ? { mark: "ok", label, detail: "なし" }
        : {
            mark: "ng",
            label,
            detail: `${String(discarded)} ファイル（${breakdownOf(reading.entries)}）→ 捨てる`,
          },
    discarded,
    digest: reading.digest,
  }
}

/** 最初のディレクトリごとの数を多い順（同数は名前の順）に3つまで。根のファイルは「直下」、残りは「ほか n」。 */
function breakdownOf(items: readonly UncommittedEntry[]): string {
  const groups = sortBy(
    entries(
      groupBy(items, ({ path }) => (path.includes("/") ? (path.split("/")[0] ?? "") : ROOT_GROUP)),
    ),
    [([, members]) => members.length, "desc"],
    ([name]) => name,
  ).map(([name, members]) => ({ name, count: members.length }))
  const rest = groups.slice(BREAKDOWN_LIMIT).reduce((sum, { count }) => sum + count, 0)
  return [
    ...groups.slice(0, BREAKDOWN_LIMIT).map(({ name, count }) => `${name} ${String(count)}`),
    ...(rest > 0 ? [`ほか ${String(rest)}`] : []),
  ].join("・")
}

/** detached HEAD の、どのブランチにも無いコミットは消すと失うので、既定のブランチとの差が読めなくても先に見る。 */
function commitsCheckOf({
  defaultBranch,
  branch,
  commits,
}: WorktreeGitInspection): WorktreeChecks["commits"] {
  const label = `${defaultBranch} に無いコミット`
  const orphans = branch.kind === "detached" ? branch.orphans : undefined
  if (orphans?.kind === "unreadable") {
    return {
      row: { mark: "ng", label, detail: "読めなかった → 消さない" },
      block: "detached HEAD のコミットがどこかのブランチにあるか読めなかったので消さない",
    }
  }
  if (orphans !== undefined && orphans.count > 0) {
    const ahead = commits.kind === "read" ? `${String(commits.ahead)} 件・うち ` : ""
    return {
      row: {
        mark: "ng",
        label,
        detail: `${ahead}${String(orphans.count)} 件はどのブランチにも無い → 消さない`,
      },
      block: `どのブランチにも無いコミットが ${String(orphans.count)} 件あるので消さない（detached HEAD）`,
    }
  }
  if (commits.kind === "unreadable") {
    return { row: { mark: "none", label, detail: "読めなかった" } }
  }
  if (commits.ahead === 0) {
    return { row: { mark: "ok", label, detail: "なし" } }
  }
  const where =
    orphans === undefined
      ? `${pushTextOf(commits.ahead, commits.unpushed)} → ブランチに残る`
      : "ほかのブランチにある → 消えない"
  return { row: { mark: "warn", label, detail: `${String(commits.ahead)} 件・${where}` } }
}

function pushTextOf(ahead: number, unpushed?: number): string {
  switch (unpushed) {
    case undefined:
      return "origin が無い"
    case 0:
      return "origin に push 済み"
    case ahead:
      return "push していない"
    default:
      return `うち ${String(unpushed)} 件は push していない`
  }
}

function branchCheckOf(branch: BranchInspection, defaultBranch: string): WorktreeChecks["branch"] {
  if (branch.kind === "detached") {
    return { row: { mark: "none", label: "ブランチ", detail: "無い（detached HEAD）" } }
  }
  const label = `ブランチ ${branch.name}`
  switch (branch.kind) {
    case "merged":
      return {
        row: branch.inHead
          ? { mark: "ok", label, detail: `${branch.base} にマージ済み → 一緒に消す` }
          : {
              mark: "none",
              label,
              detail: `${branch.base} にマージ済み・本体のチェックアウトに無い → 残す（git branch -d が断る）`,
            },
        deleteAfter: branch.name,
      }
    case "unmerged":
      return { row: { mark: "none", label, detail: `${defaultBranch} にマージしていない → 残す` } }
    case "unreadable":
      return { row: { mark: "none", label, detail: "マージを確かめられない → 消さずに残す" } }
    case "default":
      return { row: { mark: "none", label, detail: "既定のブランチ → 残す" } }
  }
}

function submodulesCheckOf(
  reading: WorktreeGitInspection["submodules"],
): WorktreeChecks["submodules"] {
  const label = "サブモジュール"
  if (reading.kind === "unreadable") {
    return {
      row: { mark: "ng", label, detail: "読めなかった → 消さない" },
      block: "サブモジュールを読めなかったので消さない",
      initialized: 0,
    }
  }
  const { initialized, unpushed } = reading
  if (unpushed.length > 0) {
    const counts = unpushed.map(
      ({ path, count }) => `${path} に remote に無いコミット ${String(count)} 件`,
    )
    const places = unpushed.map(({ path, count }) => `${path} ${String(count)} 件`)
    return {
      row: { mark: "ng", label, detail: `${counts.join("・")} → 消さない` },
      block: `サブモジュールに remote に無いコミットがあるので消さない（${places.join("・")}）`,
      initialized,
    }
  }
  return {
    row: {
      mark: "ok",
      label,
      detail: initialized === 0 ? "なし" : `${String(initialized)} 個・remote に無いコミットなし`,
    },
    initialized,
  }
}
