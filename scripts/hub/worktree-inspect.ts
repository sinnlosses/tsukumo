// 作業ツリーを消す前の検査の形と、git の出力の読み方、ダイアログに出す行・ボタンの語・赤い帯の決め方。外の世界に触らない。
// 検査ごとの行の字と、消さない理由・捨てる項目・`git branch -d` を打つ枝は `worktreeChecks` の1か所で決め、表示とサーバの検査し直しはどちらもそれを読む。

import { createHash } from "node:crypto"

import { entries, groupBy, sortBy } from "remeda"

/** 検査する作業ツリー。`repositoryCwd` は本体のチェックアウト、`branch` は `refs/heads/` を外した名前で、detached HEAD では無い。 */
export type WorktreeTarget = {
  readonly repositoryCwd: string
  readonly path: string
  readonly branch?: string
}

/** `git status --porcelain` の項目1つ。`status` は2字の状態、`path` は作業ツリーの根からのパス。 */
export type PorcelainEntry = {
  readonly status: string
  readonly path: string
}

/** 読めた値か、失敗・時間切れで読めなかったか。 */
type Reading<T extends object> = ({ readonly kind: "ok" } & T) | { readonly kind: "unreadable" }

/**
 * ブランチの検査。`merged` の `base` は祖先だった既定の ref の短い名前（`main`・`origin/main`）、
 * `inHead` は本体のチェックアウトの HEAD がその枝を含むか（`git branch -d` が見る先）。
 * `detached` の `orphans` はどのブランチにも remote にも無いコミットの件数。
 */
export type BranchInspection =
  | { readonly kind: "detached"; readonly orphans: Reading<{ readonly count: number }> }
  | { readonly kind: "default"; readonly name: string }
  | {
      readonly kind: "merged"
      readonly name: string
      readonly base: string
      readonly inHead: boolean
    }
  | { readonly kind: "unmerged"; readonly name: string }
  | { readonly kind: "unreadable"; readonly name: string }

/** サブモジュール1つの、どの remote にも無いコミットの件数。 */
export type SubmoduleUnpushed = {
  readonly path: string
  readonly count: number
}

/**
 * git で読む4つの検査。`commits` の `ahead` は既定のブランチに無いコミットの件数、`unpushed` はそのうち origin に無い件数で、
 * origin の無いリポジトリでは無い。`submodules` の `paths` は初期化したサブモジュール、`unpushed` は remote に無いコミットのあるもの。
 */
export type WorktreeGitInspection = {
  readonly defaultBranch: string
  readonly uncommitted: Reading<{ readonly entries: readonly PorcelainEntry[] }>
  readonly commits: Reading<{ readonly ahead: number; readonly unpushed?: number }>
  readonly branch: BranchInspection
  readonly submodules: Reading<{
    readonly paths: readonly string[]
    readonly unpushed: readonly SubmoduleUnpushed[]
  }>
}

/** ハブが起こした部屋（`port` あり）か起動中の行（`port` なし。`name` は作業ツリーの名前）。`child` は止める子の番号。 */
export type SpawnedRoom = {
  readonly child: number
  readonly name: string
  readonly port?: number
}

/** 作業ツリーで動く部屋。`spawned` は先に止める相手、`external` は外の部屋、`failed` は消したあとに消す失敗の行の子の番号。 */
export type WorktreeRooms = {
  readonly spawned: readonly SpawnedRoom[]
  readonly external: readonly { readonly name: string; readonly port: number }[]
  readonly failed: readonly number[]
}

/** 検査の行の印。`none` は消えるものが無く、見本どおり `ok` の色で「–」を描く。 */
export type CheckMark = "ok" | "warn" | "ng" | "none"

export type CheckRow = {
  readonly mark: CheckMark
  readonly label: string
  readonly detail: string
}

/** 検査の名前ごとの判定。効果を持てる検査だけがその欄を持つ。 */
export type WorktreeChecks = {
  readonly uncommitted: {
    readonly row: CheckRow
    readonly block?: string
    readonly entries: readonly PorcelainEntry[]
  }
  readonly commits: { readonly row: CheckRow; readonly block?: string }
  readonly branch: { readonly row: CheckRow; readonly deleteAfter?: string }
  readonly submodules: {
    readonly row: CheckRow
    readonly block?: string
    readonly initialized: number
  }
}

/** ダイアログに出した状態の印。削除の要求で送り返させ、サーバが検査し直した結果と比べる。 */
export type RemovalSeen = {
  readonly uncommittedDigest: string
  readonly uncommittedCount: number
  readonly roomChildren: readonly number[]
}

/**
 * 削除のダイアログに出すもの。部屋の行はページが状態の語を足して組むので並びだけを渡す。
 * `discard` は捨てる指示を送るか、`blocked` は消さない印（押すボタンを止める）。
 */
export type WorktreeInspectionView = {
  readonly rooms: readonly { readonly name: string; readonly port?: number }[]
  readonly rows: readonly CheckRow[]
  readonly submit: string
  readonly discard: boolean
  readonly alert?: string
  readonly blocked: boolean
  readonly seen: RemovalSeen
}

/** `git submodule status` の1行。初期化していないもの（行の頭が `-`）は作業ツリーに中身が無い。 */
export type SubmoduleStatus = {
  readonly path: string
  readonly initialized: boolean
}

const SUBMODULE_STATUS_LINE = /^([ +\-U])[0-9a-f]+ (.+?)(?: \(.*\))?$/u

/** `git status --porcelain -z` の出力。名前の変更・複製の項（`R`・`C`）は次の欄の元のパスを読み飛ばす。 */
export function parsePorcelainEntries(output: string): readonly PorcelainEntry[] {
  const fields = output.split("\0")
  const parsed: PorcelainEntry[] = []
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index] ?? ""
    if (field.length >= 4) {
      const status = field.slice(0, 2)
      parsed.push({ status, path: field.slice(3) })
      if (/[RC]/u.test(status)) {
        index += 1
      }
    }
  }
  return parsed
}

/** `git submodule status --recursive` の出力。末尾の ` (heads/main)` は外す。 */
export function parseSubmoduleStatus(output: string): readonly SubmoduleStatus[] {
  return output.split("\n").flatMap((line) => {
    const match = SUBMODULE_STATUS_LINE.exec(line)
    return match?.[1] === undefined || match[2] === undefined
      ? []
      : [{ path: match[2], initialized: match[1] !== "-" }]
  })
}

/** 消さない理由。未コミット → コミット → サブモジュールの順の最初。 */
export function checksBlock(checks: WorktreeChecks): string | undefined {
  return checks.uncommitted.block ?? checks.commits.block ?? checks.submodules.block
}

/** 部屋の行を除く4行は `worktreeChecks` の順、赤い帯は消さない理由（`checksBlock`）か捨てる知らせ。 */
export function inspectionView(
  git: WorktreeGitInspection,
  rooms: WorktreeRooms,
): WorktreeInspectionView {
  const checks = worktreeChecks(git)
  const block = checksBlock(checks)
  const { entries: discarded } = checks.uncommitted
  const count = discarded.length
  const stopping = rooms.spawned.length > 0
  const notice =
    count === 0
      ? undefined
      : `未コミットの変更 ${String(count)} ファイルは戻せない。${stopping ? "残すなら先にその部屋でコミットする。" : "残すなら先にコミットする。"}`
  const alert = block ?? notice
  return {
    rooms: rooms.spawned.map(({ name, port }) => ({
      name,
      ...(port === undefined ? {} : { port }),
    })),
    rows: [checks.uncommitted.row, checks.commits.row, checks.branch.row, checks.submodules.row],
    submit: SUBMIT_LABELS[`${stopping ? "stop" : "keep"}-${count > 0 ? "discard" : "clean"}`],
    discard: count > 0,
    ...(alert === undefined ? {} : { alert }),
    blocked: block !== undefined,
    seen: {
      uncommittedDigest: uncommittedDigest(discarded),
      uncommittedCount: count,
      roomChildren: rooms.spawned.map(({ child }) => child).toSorted((a, b) => a - b),
    },
  }
}

/**
 * 項目の指紋。状態とパスの集まりだけを見る（並びと、既に並んだファイルの中身の書き足しは見ない）。
 * ダイアログに出したあとに項目が変わったかを、サーバが検査し直して比べる。
 */
export function uncommittedDigest(items: readonly PorcelainEntry[]): string {
  const lines = items.map(({ status, path }) => `${status}\0${path}`).toSorted()
  return createHash("sha256").update(lines.join("\n")).digest("hex")
}

/**
 * 検査ごとの判定。`block` は消さない理由、`entries` は捨てる項目（読めなければ空）、
 * `deleteAfter` は消したあとに `git branch -d` を打つ枝、`initialized` は初期化したサブモジュールの数。
 */
export function worktreeChecks(git: WorktreeGitInspection): WorktreeChecks {
  return {
    uncommitted: uncommittedCheck(git.uncommitted),
    commits: commitsCheck(git),
    branch: branchCheck(git.branch, git.defaultBranch),
    submodules: submodulesCheck(git.submodules),
  }
}

const SUBMIT_LABELS = {
  "stop-discard": "部屋を止め、変更を捨てて削除",
  "stop-clean": "部屋を止めて削除",
  "keep-discard": "変更を捨てて削除",
  "keep-clean": "削除",
} as const satisfies Record<`${"stop" | "keep"}-${"discard" | "clean"}`, string>

/** 未コミットの内訳に名前を出すディレクトリの数。 */
const BREAKDOWN_LIMIT = 3

const ROOT_GROUP = "直下"

function uncommittedCheck(
  reading: WorktreeGitInspection["uncommitted"],
): WorktreeChecks["uncommitted"] {
  const label = "未コミットの変更"
  if (reading.kind === "unreadable") {
    return {
      row: { mark: "ng", label, detail: "読めなかった → 消さない" },
      block: "未コミットの変更を読めなかったので消さない",
      entries: [],
    }
  }
  const count = reading.entries.length
  return {
    row:
      count === 0
        ? { mark: "ok", label, detail: "なし" }
        : {
            mark: "ng",
            label,
            detail: `${String(count)} ファイル（${breakdown(reading.entries)}）→ 捨てる`,
          },
    entries: reading.entries,
  }
}

/** 最初のディレクトリごとの数を多い順（同数は名前の順）に3つまで。根のファイルは「直下」、残りは「ほか n」。 */
function breakdown(items: readonly PorcelainEntry[]): string {
  const groups = sortBy(
    entries(
      groupBy(items, ({ path }) => (path.includes("/") ? (path.split("/")[0] ?? "") : ROOT_GROUP)),
    ),
    [([, members]) => members.length, "desc"],
    ([name]) => name,
  ).map(([name, members]) => ({ name, count: members.length }))
  const shown = groups
    .slice(0, BREAKDOWN_LIMIT)
    .map(({ name, count }) => `${name} ${String(count)}`)
  const rest = groups.slice(BREAKDOWN_LIMIT).reduce((sum, { count }) => sum + count, 0)
  return [...shown, ...(rest > 0 ? [`ほか ${String(rest)}`] : [])].join("・")
}

/** detached HEAD のどのブランチにも無いコミットは、既定のブランチとの差が読めなくても先に見る（消すと失う）。 */
function commitsCheck(git: WorktreeGitInspection): WorktreeChecks["commits"] {
  const label = `${git.defaultBranch} に無いコミット`
  const orphans = git.branch.kind === "detached" ? git.branch.orphans : undefined
  const ahead = git.commits.kind === "ok" ? git.commits.ahead : undefined
  if (orphans?.kind === "unreadable") {
    return {
      row: { mark: "ng", label, detail: "読めなかった → 消さない" },
      block: "detached HEAD のコミットがどこかのブランチにあるか読めなかったので消さない",
    }
  }
  if (orphans !== undefined && orphans.count > 0) {
    const lost = `${String(orphans.count)} 件はどのブランチにも無い`
    return {
      row: {
        mark: "ng",
        label,
        detail: `${ahead === undefined ? "" : `${String(ahead)} 件・うち `}${lost} → 消さない`,
      },
      block: `どのブランチにも無いコミットが ${String(orphans.count)} 件あるので消さない（detached HEAD）`,
    }
  }
  if (git.commits.kind === "unreadable") {
    return { row: { mark: "none", label, detail: "読めなかった" } }
  }
  const { unpushed } = git.commits
  if (git.commits.ahead === 0) {
    return { row: { mark: "ok", label, detail: "なし" } }
  }
  const where =
    orphans !== undefined
      ? "ほかのブランチにある → 消えない"
      : unpushed === undefined
        ? "origin が無い → ブランチに残る"
        : unpushed === 0
          ? "origin に push 済み → ブランチに残る"
          : unpushed === git.commits.ahead
            ? "push していない → ブランチに残る"
            : `うち ${String(unpushed)} 件は push していない → ブランチに残る`
  return { row: { mark: "warn", label, detail: `${String(git.commits.ahead)} 件・${where}` } }
}

function branchCheck(branch: BranchInspection, defaultBranch: string): WorktreeChecks["branch"] {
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

function submodulesCheck(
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
  const initialized = reading.paths.length
  if (reading.unpushed.length > 0) {
    const counts = reading.unpushed.map(
      ({ path, count }) => `${path} に remote に無いコミット ${String(count)} 件`,
    )
    const where = reading.unpushed.map(({ path, count }) => `${path} ${String(count)} 件`)
    return {
      row: { mark: "ng", label, detail: `${counts.join("・")} → 消さない` },
      block: `サブモジュールに remote に無いコミットがあるので消さない（${where.join("・")}）`,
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
