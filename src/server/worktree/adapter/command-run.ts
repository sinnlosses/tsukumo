// 作業ツリーの読みと操作のコマンドを起こす関数。シェルを通さずに起こし、例外を投げない。

import { execFile } from "node:child_process"

import { isMissingFileError } from "../../adapter/lib/missing-file-error.ts"

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024

/** `reason` は失敗の理由の1行。 */
export type CommandOutcome =
  | { readonly kind: "output"; readonly stdout: string }
  | {
      readonly kind: "failed"
      readonly exitCode: number
      readonly stdout: string
      readonly reason: string
    }
  | { readonly kind: "timed-out" }
  | { readonly kind: "aborted" }
  | { readonly kind: "missing" }

export type CommandEnv = Readonly<Record<string, string | undefined>>

export type CommandRunOptions = {
  readonly cwd: string
  readonly env: CommandEnv
  readonly timeoutMs: number
  /** 鳴ったらコマンドを止める。 */
  readonly signal?: AbortSignal
}

/** `missing` はコマンドか `cwd` が無い。ほかのシグナルで止まったときは終了コード -1 の `failed`。 */
export function runCommand(
  command: string,
  args: readonly string[],
  { cwd, env, timeoutMs, signal }: CommandRunOptions,
): Promise<CommandOutcome> {
  return new Promise((resolve) => {
    const child = execFile(
      command,
      args,
      { cwd, env, signal, timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ kind: "output", stdout })
        } else if (signal?.aborted === true) {
          resolve({ kind: "aborted" })
        } else if (isMissingFileError(error)) {
          resolve({ kind: "missing" })
        } else if (error.killed === true && error.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
          resolve({ kind: "timed-out" })
        } else {
          const exitCode = typeof error.code === "number" ? error.code : -1
          const reason = failureLineOf(stderr, stdout) ?? `終了コード ${String(exitCode)}`
          resolve({ kind: "failed", exitCode, stdout, reason })
        }
      },
    )
    // 入力を待つコマンドが、時間切れまで止まらないようにする。
    child.stdin?.end()
  })
}

/** 画面に出す、終わらなかった理由の1行。 */
export function commandFailureText(
  command: string,
  outcome: Exclude<CommandOutcome, { readonly kind: "output" }>,
): string {
  switch (outcome.kind) {
    case "failed":
      return outcome.reason
    case "timed-out":
      return `${command} が時間切れになった`
    case "aborted":
      return `${command} を止めた`
    case "missing":
      return `${command} を起こせなかった`
  }
}

/** stderr の `fatal:`・`error:` で始まる最初の行、無ければ stderr の最後の行、それも無ければ stdout の最後の行（pnpm は理由を stdout に出す）。 */
function failureLineOf(stderr: string, stdout: string): string | undefined {
  const errorLines = filledLinesOf(stderr)
  return (
    errorLines.find((line) => /^(?:fatal|error):/u.test(line)) ??
    errorLines.at(-1) ??
    filledLinesOf(stdout).at(-1)
  )
}

function filledLinesOf(text: string): readonly string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
}
