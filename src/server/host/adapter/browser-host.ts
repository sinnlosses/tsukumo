// macOS の既定のブラウザ・アプリで開くホスト（`TSUKUMO_HOST=browser`）。
//
// `open` コマンドを呼ぶのはこのファイルだけ（この境界は検査が落とす）。
//   showView → open <url>。呼ぶたびに OS の既定のブラウザで新しいタブが開く。
//              開いたタブを名指せないので、`checkShown`・`bringToFront` は持たない。
//   openFile → open <path>。拡張子に結び付いた OS の既定のアプリが開く。
//   openExportedFile → open <path> か open -R <path>。書き出した最終レポートを開く・Finder で表示する（ホストの種類に関わらず使う）。

import { execFile } from "node:child_process"

import { isObjectType } from "remeda"

import { isMissingFileError } from "../../adapter/lib/missing-file-error.ts"
import type { Host, HostResult, ShowViewResult } from "../core/host.ts"

const OPEN_COMMAND = "open"

/** `open` コマンド1回に許す時間。 */
const OPEN_COMMAND_TIMEOUT_MS = 5_000

/** ブラウザのアダプタを作る。`open` が無い環境でも、失敗を返すだけで例外は投げない。 */
export function createBrowserHost(): Host {
  return { showView: (url) => showView(url), openFile: (path) => openTarget(path) }
}

/**
 * 書き出した最終レポートを開く（`browser` は `open <パス>`、`finder` は `open -R <パス>`）。
 * ホストの種類に関わらず `open` を使う（Orca のホストの `openFile` はエディタで開くため）。
 * 渡すのは書き出した側が書いたと覚えているパスだけ。
 */
export async function openExportedFile(path: string, mode: "browser" | "finder"): Promise<boolean> {
  const opened = await openTarget(path, mode === "finder" ? ["-R"] : [])
  return opened.kind === "ok"
}

async function showView(url: string): Promise<ShowViewResult> {
  const opened = await openTarget(url)
  return opened.kind === "ok"
    ? {
        kind: "ok",
        close: () =>
          Promise.resolve({
            kind: "failed",
            reason: "ブラウザのタブは tsukumo から閉じられない",
          }),
      }
    : opened
}

/**
 * `open` を1回呼ぶ。理由には実行したコマンドラインを入れない（引数の URL の起動トークンやパスが紛れ込むため）。
 * `--` を挟み、`-` で始まる値をオプションと読ませない。
 */
function openTarget(target: string, flags: readonly string[] = []): Promise<HostResult> {
  return new Promise((resolve) => {
    execFile(
      OPEN_COMMAND,
      [...flags, "--", target],
      { encoding: "utf8", timeout: OPEN_COMMAND_TIMEOUT_MS },
      (error) => {
        if (error === null) {
          resolve({ kind: "ok" })
          return
        }

        resolve({ kind: "failed", reason: describeFailure(error) })
      },
    )
  })
}

function describeFailure(error: unknown): string {
  if (isMissingFileError(error)) {
    return `${OPEN_COMMAND} コマンドが見つからない`
  }

  const exitCode =
    isObjectType(error) && "code" in error && typeof error.code === "number"
      ? error.code
      : undefined
  return exitCode === undefined
    ? `${OPEN_COMMAND} が失敗した`
    : `${OPEN_COMMAND} が失敗した（終了コード ${String(exitCode)}）`
}
