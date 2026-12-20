// ホスト依存の操作（`Host`）を cmux の CLI で実装するアダプタ。
//
// `cmux` コマンドを呼ぶのはこのファイルだけ（この境界は検査が落とす）。
// 実際に cmux が動いていないと showView などの挙動そのものは確かめられないので、ここは（境界のテストを除き）自動テストの対象にしない。
//
// cmux CLI の対応関係:
//   showView → cmux --json tree --workspace <id> でオリジンとパスが同じブラウザのタブを探し、
//              あれば cmux browser --surface <ref> navigate <新しい URL>、
//              無ければ cmux --json identify の caller.pane_ref のペインへ
//              cmux --json new-surface --type browser --pane <pane_ref> --url <url> --focus true
//   close    → cmux close-surface --surface <ref>（ブラウザのタブなので --force は付けない）
//   checkShown → cmux --json tree --workspace <id> にその ref のタブがあるか
//   bringToFront → cmux select-workspace --workspace <id> → cmux focus-panel --panel <ref> --workspace <id>
//              （見せたタブを ref で名指す。<id> が無ければ select-workspace を打たず、--workspace も付けない）
//   openFile → cmux open <絶対パス> --focus true（cmux のファイルのプレビューのタブに開く）
//   bringViewToFront → ワークスペースで絞らない cmux --json tree でオリジンとパスが同じブラウザのタブを探し、
//              あれば cmux select-workspace --workspace <ws> → cmux focus-panel --panel <ref> --workspace <ws>、
//              無ければ開かずに missing。tree は --all を付けないので、見るのは今のウィンドウだけ
//
// URL のクエリを見比べないのは、起動ごとにトークンが変わるため（`?t=<起動トークン>`）。同じ場所を指すタブは貼り直して1つに保つ。
// `navigate` が失敗しても新しく開かない（倒すとタブが増える）。開き直すのは一覧にそのタブが無かったときだけ。
// 失敗の理由は固定の語・コマンドが無いこと・終了コードだけで組み、標準出力・標準エラーの文は読まない。

import { execFile } from "node:child_process"
import { resolve as resolvePath } from "node:path"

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
import {
  parseCmuxBrowserSurfaces,
  parseCmuxCallerPane,
  parseCmuxCreatedSurface,
  parseCmuxSurfacePresence,
  parseCmuxWorkspaceBrowserSurfaces,
} from "./cmux-surface.ts"

const CMUX_COMMAND = "cmux"

/** `cmux` コマンド1回に許す時間。応答しない `cmux` を待ち続けないための上限。 */
const CMUX_COMMAND_TIMEOUT_MS = 5_000

/**
 * cmux のアダプタを作る。`cmux` が入っていない環境でも、失敗を返すだけで例外は投げない。
 * `workspaceId` は tsukumo を起こしたワークスペースで、タブの一覧をそこに絞る。
 */
export function createCmuxHost(options: { readonly workspaceId?: string }): Host {
  const workspaceArgs =
    options.workspaceId === undefined ? [] : ["--workspace", options.workspaceId]
  return {
    showView: (url) => showView(url, workspaceArgs),
    openFile: (path) => openFile(path),
    bringViewToFront: (view) => bringViewToFront(view.url),
  }
}

async function showView(url: string, workspaceArgs: readonly string[]): Promise<ShowViewResult> {
  const result = await openOrReuseView(url, workspaceArgs)
  return result.kind === "ok"
    ? {
        kind: "ok",
        close: () => closeSurface(result.ref),
        checkShown: () => checkSurfaceShown(result.ref, workspaceArgs),
        bringToFront: () => focusSurface(result.ref, workspaceArgs),
      }
    : { kind: "failed", reason: result.reason }
}

type ViewResult =
  | { readonly kind: "ok"; readonly ref: string }
  | { readonly kind: "failed"; readonly reason: string }

/** URL のビューを見せ、使い回した・新しく開いたタブの `ref` を返す。 */
async function openOrReuseView(url: string, workspaceArgs: readonly string[]): Promise<ViewResult> {
  const [ref] = await findViewSurfaceRefs(url, workspaceArgs)
  if (ref !== undefined) {
    // 一覧にあったタブはそのまま使い、URL を貼り直す（トークンが変わっていても同じタブに載る）。
    const moved = await runCmux(["browser", "--surface", ref, "navigate", url], "ビューを開き直す")
    return moved.kind === "ok" ? { kind: "ok", ref } : { kind: "failed", reason: moved.reason }
  }

  return openSurface(url)
}

/** tsukumo を起こしたペインに、新しいブラウザのタブを開いて前に出す。 */
async function openSurface(url: string): Promise<ViewResult> {
  const identified = await runCmux(["--json", "identify"], "呼んだペインを調べる")
  if (identified.kind === "failed") {
    return { kind: "failed", reason: identified.reason }
  }
  const { paneRef } = parseCmuxCallerPane(parseJson(identified.stdout))
  if (paneRef === undefined) {
    return { kind: "failed", reason: "呼んだペインを読めない" }
  }

  const created = await runCmux(
    [
      "--json",
      "new-surface",
      "--type",
      "browser",
      "--pane",
      paneRef,
      "--url",
      url,
      "--focus",
      "true",
    ],
    "タブを開く",
  )
  if (created.kind === "failed") {
    return { kind: "failed", reason: created.reason }
  }

  const { ref } = parseCmuxCreatedSurface(parseJson(created.stdout))
  return ref === undefined
    ? { kind: "failed", reason: "作ったタブの ref を読めない" }
    : { kind: "ok", ref }
}

async function closeSurface(ref: string): Promise<HostResult> {
  const result = await runCmux(["close-surface", "--surface", ref], "タブを閉じる")
  return result.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: result.reason }
}

async function focusSurface(ref: string, workspaceArgs: readonly string[]): Promise<HostResult> {
  if (workspaceArgs.length > 0) {
    const selected = await runCmux(["select-workspace", ...workspaceArgs], "ワークスペースを選ぶ")
    if (selected.kind === "failed") {
      return { kind: "failed", reason: selected.reason }
    }
  }
  const focused = await runCmux(["focus-panel", "--panel", ref, ...workspaceArgs], "タブへ移る")
  return focused.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: focused.reason }
}

async function checkSurfaceShown(
  ref: string,
  workspaceArgs: readonly string[],
): Promise<ViewPresence> {
  const listed = await runCmux(["--json", "tree", ...workspaceArgs], "タブ一覧を取得する")
  return listed.kind === "ok"
    ? parseCmuxSurfacePresence(parseJson(listed.stdout), ref)
    : { kind: "failed", reason: listed.reason }
}

/**
 * ファイルを1つ、cmux のプレビューのタブで開く。
 * 相対パスの解き方は cmux に任せず、起こしたディレクトリから絶対パスにして渡す（`-` で始まる値を引数と読まれる心配も消える）。
 */
async function openFile(path: string): Promise<HostResult> {
  const opened = await runCmux(["open", resolvePath(path), "--focus", "true"], "ファイルを開く")
  return opened.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: opened.reason }
}

/**
 * 同じビューを開いているブラウザのタブを、どのワークスペースにあっても探し、そのワークスペースを選んでタブへ移る。
 * 比べるのはオリジンとパスだけ。一覧に無ければ新しく開かない。
 */
async function bringViewToFront(url: string): Promise<BringViewToFrontResult> {
  const listed = await runCmux(["--json", "tree"], "タブ一覧を取得する")
  if (listed.kind === "failed") {
    return { kind: "failed", reason: listed.reason }
  }

  const wanted = viewLocation(url)
  const surface = parseCmuxWorkspaceBrowserSurfaces(parseJson(listed.stdout)).find(
    (candidate) => viewLocation(candidate.url) === wanted,
  )
  if (surface === undefined) {
    return { kind: "missing" }
  }

  const selected = await runCmux(
    ["select-workspace", "--workspace", surface.workspaceRef],
    "ワークスペースを選ぶ",
  )
  if (selected.kind === "failed") {
    return { kind: "failed", reason: selected.reason }
  }
  const focused = await runCmux(
    ["focus-panel", "--panel", surface.ref, "--workspace", surface.workspaceRef],
    "タブへ移る",
  )
  return focused.kind === "ok" ? { kind: "ok" } : { kind: "failed", reason: focused.reason }
}

/**
 * 同じビューを開いているブラウザのタブの `ref` を探す。比べるのはオリジンとパスだけで、クエリは見ない。
 * 一覧が取れないときは空を返し、新しく開く側に倒す。
 */
async function findViewSurfaceRefs(
  url: string,
  workspaceArgs: readonly string[],
): Promise<readonly string[]> {
  const listed = await runCmux(["--json", "tree", ...workspaceArgs], "タブ一覧を取得する")
  if (listed.kind === "failed") {
    return []
  }

  const wanted = viewLocation(url)
  return parseCmuxBrowserSurfaces(parseJson(listed.stdout))
    .filter((surface) => viewLocation(surface.url) === wanted)
    .map((surface) => surface.ref)
}

/**
 * タブが同じビューを指しているかを比べるための鍵（オリジン + パス）。
 * URL として読めない値はそのまま返し、文字列一致に倒す。
 */
function viewLocation(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.origin}${parsed.pathname}`
  } catch {
    // URL として読めない文字列は、そのまま場所として返す
    return url
  }
}

type CommandOutput =
  | { readonly kind: "ok"; readonly stdout: string }
  | { readonly kind: "failed"; readonly reason: string }

/**
 * `cmux` を1回呼ぶ。`label` は失敗したときの理由に使う、値を含まない固定の日本語。
 * `args` と標準出力・標準エラーは理由の組み立てに使わない（URL の起動トークンやパスが紛れ込むため）。
 */
function runCmux(args: readonly string[], label: string): Promise<CommandOutput> {
  return new Promise((resolve) => {
    execFile(
      CMUX_COMMAND,
      [...args],
      { encoding: "utf8", timeout: CMUX_COMMAND_TIMEOUT_MS },
      (error, stdout) => {
        if (error === null) {
          resolve({ kind: "ok", stdout })
          return
        }

        resolve({ kind: "failed", reason: describeFailure(label, error) })
      },
    )
  })
}

function describeFailure(label: string, error: unknown): string {
  if (isMissingFileError(error)) {
    return `${CMUX_COMMAND} コマンドが見つからない`
  }

  const exitCode =
    isObjectType(error) && "code" in error && typeof error.code === "number"
      ? error.code
      : undefined
  return exitCode === undefined
    ? `${CMUX_COMMAND} ${label} が失敗した`
    : `${CMUX_COMMAND} ${label} が失敗した（終了コード ${String(exitCode)}）`
}
