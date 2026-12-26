// macOS の既定のブラウザ・アプリで開くホスト（`TSUKUMO_HOST=browser`）。
//
// `open` コマンドを呼ぶのはこのファイルだけ（この境界は検査が落とす）。
//   showView → open <url>。呼ぶたびに OS の既定のブラウザで新しいタブが開く。
//              開いたタブを名指せないので、`checkShown`・`bringToFront` は持たない。
//   openFile → open <cwd から解いた絶対パス>。拡張子に結び付いた OS の既定のアプリが開く。
//   openExportedFile → open <path> か open -R <path>。書き出した最終レポートを開く・Finder で表示する（ホストの種類に関わらず使う）。

import { execFile } from "node:child_process"
import { resolve as resolvePath } from "node:path"

import type { Host, HostResult, ShowViewResult } from "../core/host.ts"
import { describeCommandFailure } from "./command-failure.ts"

const OPEN_COMMAND = "open"

/** `open` コマンド1回に許す時間。 */
const OPEN_COMMAND_TIMEOUT_MS = 5_000

/** ブラウザのアダプタを作る。`open` が無い環境でも、失敗を返すだけで例外は投げない。 */
export function createBrowserHost(): Host {
  return {
    showView: (url) => showView(url),
    openFile: (file) => openTarget(resolvePath(file.cwd, file.path)),
  }
}

/**
 * 書き出した最終レポートを開く（`browser` は `open <パス>`、`finder` は `open -R <パス>`）。
 * ホストの種類に関わらず `open` を使う（ホストの `openFile` の開き先は、cmux がファイルのプレビューのタブ、browser が OS の既定のアプリと違うため）。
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

        resolve({
          kind: "failed",
          reason: describeCommandFailure(OPEN_COMMAND, undefined, error),
        })
      },
    )
  })
}
