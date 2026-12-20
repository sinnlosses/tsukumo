// ホスト依存の操作（`Host`）を Orca の CLI で実装するアダプタ。
//
// `orca` コマンドを呼ぶのはこのファイルだけ（この境界は検査が落とす）。
// 実際に Orca が動いていないと showView などの挙動そのものは確かめられないので、ここは（境界のテストを除き）自動テストの対象にしない。
//
// Orca CLI の対応関係（v1.4.x で実測。`orca tab goto` は無い）:
//   showView → orca tab list --json でオリジンとパスが同じタブを探し、
//              あれば orca goto --url <新しい URL> --page <pageId> --json、
//              無ければ orca tab create --url <url> --json
//   checkShown → orca tab list --json にそのページIDのタブがあるか
//              （`--worktree` は付けず、`tab create` と同じ範囲を見る）
//   bringToFront → orca tab switch --page <pageId> --focus --json（見せたタブをページIDで名指す）
//   bringViewToFront → orca tab list --worktree path:<cwd> --json でオリジンとパスが同じタブを探し、
//              あれば orca tab switch --page <pageId> --worktree path:<cwd> --focus --json、無ければ開かずに missing
//   openFile → orca file open <path> --json（行番号を渡す引数は無い）。
//              `--worktree` は省き、cwd から作業ツリーを推してもらう。
//              tsukumo は起こしたディレクトリでそのまま動くので、この execFile の cwd（既定は tsukumo 自身の process.cwd()）がそのまま合う（`orca agent-context --json` で実測）。
//
// URL のクエリを見比べないのは、起動ごとにトークンが変わるため（`?t=<起動トークン>`）。同じ場所を指すタブは貼り直して1つに保つ。
// `goto` が `ok: false` を返しても `tab create` に倒さない（読み込みに失敗しても遷移自体は起きており、倒すとタブが増える）。
// 開き直すのは一覧にそのタブが無かったときだけ。

import { execFile } from "node:child_process"

import { isObjectType } from "remeda"

import { parseJson } from "../../../shared/utils/parse-json.ts"
import { isMissingFileError } from "../../adapter/lib/missing-file-error.ts"
import type {
  BringViewToFrontResult,
  Host,
  HostResult,
  ShowViewResult,
  ViewPresence,
} from "../core/host.ts"
import { readOrcaFailure } from "./orca-failure.ts"
import { parseOrcaCreatedPageId, parseOrcaTabList, parseOrcaTabPresence } from "./orca-tab.ts"

const ORCA_COMMAND = "orca"

/** `orca` コマンド1回に許す時間。応答しない `orca` を待ち続けないための上限。 */
const ORCA_COMMAND_TIMEOUT_MS = 5_000

/** Orca のアダプタを作る。`orca` が入っていない環境でも、失敗を返すだけで例外は投げない。 */
export function createOrcaHost(): Host {
  return {
    showView: (url) => showView(url),
    openFile: (path) => openFile(path),
    bringViewToFront: (view) => bringViewToFront(view),
  }
}

async function showView(url: string): Promise<ShowViewResult> {
  const result = await openOrReuseView(url)
  return result.kind === "ok"
    ? {
        kind: "ok",
        close: () => closeTab(result.pageId),
        checkShown: () => checkTabShown(result.pageId),
        bringToFront: () => switchToTab(result.pageId),
      }
    : { kind: "failed", reason: result.reason }
}

/**
 * URL のビューを見せ、使い回した・新しく開いたタブのページIDを返す。
 */
async function openOrReuseView(
  url: string,
): Promise<
  | { readonly kind: "ok"; readonly pageId: string }
  | { readonly kind: "failed"; readonly reason: string }
> {
  const pageId = await findViewPageId(url)
  if (pageId !== undefined) {
    // 一覧にあったタブはそのまま使い、URL を貼り直す（トークンが変わっていても同じタブに載る）。
    const moved = await runOrca(
      ["goto", "--url", url, "--page", pageId, "--json"],
      "ビューを開き直す",
    )
    return moved.kind === "ok" ? { kind: "ok", pageId } : { kind: "failed", reason: moved.reason }
  }

  return openTab(url)
}

/** 新しいタブを開き、そのページIDを返す。 */
async function openTab(
  url: string,
): Promise<
  | { readonly kind: "ok"; readonly pageId: string }
  | { readonly kind: "failed"; readonly reason: string }
> {
  const created = await runOrca(["tab", "create", "--url", url, "--json"], "タブを開く")
  if (created.kind === "failed") {
    return { kind: "failed", reason: created.reason }
  }

  const pageId = parseOrcaCreatedPageId(parseJson(created.stdout))
  return pageId === undefined
    ? { kind: "failed", reason: "作ったタブのページIDを読めない" }
    : { kind: "ok", pageId }
}

/** ページIDを名指ししてタブを閉じる。 */
async function closeTab(pageId: string): Promise<HostResult> {
  const result = await runOrca(["tab", "close", "--page", pageId, "--json"], "タブを閉じる")
  return result.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: result.reason }
}

async function switchToTab(pageId: string): Promise<HostResult> {
  const switched = await runOrca(
    ["tab", "switch", "--page", pageId, "--focus", "--json"],
    "タブへ移る",
  )
  return switched.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: switched.reason }
}

async function checkTabShown(pageId: string): Promise<ViewPresence> {
  const listed = await runOrca(["tab", "list", "--json"], "タブ一覧を取得する")
  return listed.kind === "ok"
    ? parseOrcaTabPresence(parseJson(listed.stdout), pageId)
    : { kind: "failed", reason: listed.reason }
}

/**
 * ファイルを1つ、Orca のエディタで開く。`--worktree` は省く（cwd から作業ツリーを推してもらう）。
 * `path` が git 管理下にあるかどうかはここでは検証しない（呼び出し側が確かめてから渡す）。
 */
async function openFile(path: string): Promise<HostResult> {
  const opened = await runOrca(["file", "open", path, "--json"], "ファイルを開く")
  return opened.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: opened.reason }
}

/**
 * `cwd` の作業ツリーで同じビューを開いているタブを探し、そのタブへ切り替えて Orca の前に出す。
 * 比べるのはオリジンとパスだけ。一覧に無ければ新しく開かない。
 */
async function bringViewToFront(view: {
  readonly url: string
  readonly cwd: string
}): Promise<BringViewToFrontResult> {
  const worktreeArgs = ["--worktree", `path:${view.cwd}`]
  const listed = await runOrca(["tab", "list", ...worktreeArgs, "--json"], "タブ一覧を取得する")
  if (listed.kind === "failed") {
    return { kind: "failed", reason: listed.reason }
  }

  const wanted = viewLocation(view.url)
  const pageId = parseOrcaTabList(parseJson(listed.stdout)).find(
    (tab) => viewLocation(tab.url) === wanted,
  )?.pageId
  if (pageId === undefined) {
    return { kind: "missing" }
  }

  const switched = await runOrca(
    ["tab", "switch", "--page", pageId, ...worktreeArgs, "--focus", "--json"],
    "タブへ移る",
  )
  return switched.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: switched.reason }
}

/**
 * 同じビューを開いているタブのページIDを探す。比べるのはオリジンとパスだけで、クエリ（`?t=<起動トークン>`）は見ない。
 * 一覧が取れない・形が想定と違うときは undefined を返し、新しく開く側に倒す（推測で壊れた ID を渡さない）。
 */
async function findViewPageId(url: string): Promise<string | undefined> {
  const listed = await runOrca(["tab", "list", "--json"], "タブ一覧を取得する")
  if (listed.kind === "failed") {
    return undefined
  }

  const wanted = viewLocation(url)
  return parseOrcaTabList(parseJson(listed.stdout)).find((tab) => viewLocation(tab.url) === wanted)
    ?.pageId
}

/**
 * タブが同じビューを指しているかを比べるための鍵（オリジン + パス）。
 * URL として読めない値はそのまま返し、文字列一致に倒す（比べられない値で他のタブを掴まない）。
 */
function viewLocation(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    // URL として読めない文字列は、そのまま表示用の場所として返す
    return url
  }
}

type CommandOutput =
  | { readonly kind: "ok"; readonly stdout: string }
  | { readonly kind: "failed"; readonly reason: string }

/**
 * `orca` を1回呼ぶ。`label` は失敗したときの理由に使う、値を含まない固定の日本語。
 * `args` 自体は理由の組み立てに使わない（{@link describeFailure}）。
 */
function runOrca(args: readonly string[], label: string): Promise<CommandOutput> {
  return new Promise((resolve) => {
    execFile(
      ORCA_COMMAND,
      [...args],
      { encoding: "utf8", timeout: ORCA_COMMAND_TIMEOUT_MS },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ kind: "ok", stdout })
          return
        }

        resolve({ kind: "failed", reason: describeFailure(label, error, stdout, stderr) })
      },
    )
  })
}

/**
 * 失敗の理由を、呼び出し側が渡した固定の `label` と、失敗した事実だけで組み立てる。
 *
 * `error.message` / `error.cmd`（Node の `execFile` が作る失敗メッセージ）は参照しない。
 * これらには実行したコマンドライン全体が引数の値ごとそのまま入っており、引数に載せた値（URL の起動トークン・パス・文面）が失敗の理由に紛れ込む。
 * 安全に使えるのは終了コード（数値）だけなので、取れるときだけ添える。
 *
 * 例外は {@link readOrcaFailure} が読むエラーコードで、orca 自身が返す固定のコードの形の語だけを読む。
 * 利用者が自力で直せる失敗（一覧が古い等）を「終了コード 1」とだけ伝えても手の打ちようがないため。
 * 表に載ったコードは日本語の説明になり、載っていないコードは検索の手掛かりとして語だけを添える。
 */
function describeFailure(label: string, error: unknown, stdout: string, stderr: string): string {
  if (isMissingFileError(error)) {
    return `${ORCA_COMMAND} コマンドが見つからない`
  }

  const failure = readOrcaFailure(stdout, stderr)
  if (failure.kind === "known") {
    return failure.reason
  }
  if (failure.kind === "code") {
    return `${ORCA_COMMAND} ${label} が失敗した（${failure.code}）`
  }

  const exitCode =
    isObjectType(error) && "code" in error && typeof error.code === "number"
      ? error.code
      : undefined
  return exitCode === undefined
    ? `${ORCA_COMMAND} ${label} が失敗した`
    : `${ORCA_COMMAND} ${label} が失敗した（終了コード ${String(exitCode)}）`
}
