// 外部コマンドの呼び出しが失敗した理由の文を、ホストのアダプタで共通に組み立てる。

import { isObjectType } from "remeda"

import { isMissingFileError } from "../../adapter/lib/missing-file-error.ts"

/**
 * 失敗の理由を、呼び出し側が渡した固定の `command`・`label` と、失敗した事実だけで組み立てる。
 *
 * `error.message` / `error.cmd`（Node の `execFile` が作る失敗メッセージ）は参照しない。
 * これらには実行したコマンドライン全体が引数の値ごとそのまま入っており、引数に載せた値（URL の起動トークン・パス・文面）が失敗の理由に紛れ込む。
 * 安全に使えるのは終了コード（数値）だけなので、取れるときだけ添える。
 */
export function describeCommandFailure(
  command: string,
  label: string | undefined,
  error: unknown,
): string {
  if (isMissingFileError(error)) {
    return `${command} コマンドが見つからない`
  }

  const prefix = label === undefined ? command : `${command} ${label}`
  const exitCode =
    isObjectType(error) && "code" in error && typeof error.code === "number"
      ? error.code
      : undefined
  return exitCode === undefined
    ? `${prefix} が失敗した`
    : `${prefix} が失敗した（終了コード ${String(exitCode)}）`
}
