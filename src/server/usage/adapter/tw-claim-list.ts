// この作業ツリーで着手中のタスクとそのフェーズを、tw の読む口（`tw status --claims`）から読む。
// tw の内部の保存先（着手の登録のディレクトリ・台帳）は読まない。
// 口は子プロセスで重い（1回およそ0.3秒）ので、読み始める `prefetch` と記録だけを返す `read` に分ける。
// `read` は子プロセスを起こさず、イベントループを止めない。成功も失敗も記録する。
// 例外を投げない。打てない・読めない・着手が1件でないときは「着手していない」に倒す。

import { execFile } from "node:child_process"

import { z } from "zod"

import { parseJsonWith } from "../../../shared/utils/parse-json.ts"

/** 着手中のタスクと、その最後のフェーズ（無ければ `undefined`）。 */
export type OpenTask = { readonly taskId: string; readonly stage?: string }

/** 着手中のタスクの読み手。 */
export type OpenTaskReader = {
  /**
   * `now` は呼んだ時刻（エポックミリ秒）。口を非同期に打って結果を記録する。
   * `turn-open`（ターンを開くイベント）は新しさを見ずに読む（読みが走っていれば、終わったあとに1回だけ読み直す）。
   * `midway`（既定。ターンの途中）は、記録が古く読みが走っていないときだけ読む。
   */
  readonly prefetch: (now: number, trigger?: PrefetchTrigger) => void
  /**
   * 「着手あり」と読めた最後の記録を返す（着手なしの読みでは消えない）。
   * `since` があれば、その時刻以降に始めた読みの記録だけを返す。一度も記録していなければ `undefined`。
   */
  readonly read: (since?: number) => OpenTask | undefined
}

/** 先読みの契機。 */
export type PrefetchTrigger = "turn-open" | "midway"

/** 口の出力（1行 JSON）を返す。打てなければ `undefined`。拒否しない。 */
export type TwClaimsRunner = () => Promise<string | undefined>

const CLAIMS_TTL_MS = 10_000
/** まだ読んでいない・予約が無いことを表す時刻。どの呼び出しの時刻よりも前。 */
const NEVER = Number.NEGATIVE_INFINITY
const TW_CLAIMS_TIMEOUT_MS = 5000

/** `tw status --claims` の出力（1行 JSON）の形。 */
export const claimsSchema = z.object({
  claims: z.array(z.object({ task: z.string(), stage: z.string().nullable() })),
})

/** `tw`（パスか、PATH から引く名前）を作業先 `cwd` で打つ。 */
export function twClaimsRunner(tw: string, cwd: string): TwClaimsRunner {
  return () =>
    new Promise((resolve) => {
      try {
        execFile(
          tw,
          ["status", "--claims"],
          { cwd, timeout: TW_CLAIMS_TIMEOUT_MS, encoding: "utf8" },
          (error, stdout) => {
            resolve(error === null ? stdout : undefined)
          },
        )
      } catch {
        // tw を起こせないときは、出力なしとして返す
        resolve(undefined)
      }
    })
}

export function createOpenTaskReader(run: TwClaimsRunner): OpenTaskReader {
  // 「着手あり」と読めた最後の記録。「着手なし」の読みでは消さない。
  let found: { readonly readAt: number; readonly task: OpenTask } | undefined
  let lastReadAt = NEVER
  let running = false
  // 走っている間に来たターンを開く呼び出し（終わったあとに1回だけ読み直す。時刻は新しいほう）
  let rerunAt = NEVER
  const isFresh = (now: number): boolean => now >= lastReadAt && now - lastReadAt < CLAIMS_TTL_MS
  const start = (now: number): void => {
    running = true
    lastReadAt = now
    const settle = (output?: string): void => {
      const task = parseOpenTask(output)
      if (task !== undefined) {
        found = { readAt: now, task }
      }
      running = false
      if (rerunAt !== NEVER) {
        const next = rerunAt
        rerunAt = NEVER
        start(next)
      }
    }
    // tw が無い・失敗したときは、着手中のタスクが無いものとして扱う
    void run().then(settle, () => {
      settle()
    })
  }
  return {
    prefetch: (now, trigger = "midway") => {
      if (trigger === "turn-open") {
        if (running) {
          rerunAt = Math.max(rerunAt, now)
        } else {
          start(now)
        }
        return
      }
      if (running || isFresh(now)) {
        return
      }
      start(now)
    },
    read: (since) =>
      found !== undefined && (since === undefined || found.readAt >= since)
        ? found.task
        : undefined,
  }
}

function parseOpenTask(output?: string): OpenTask | undefined {
  if (output === undefined) {
    return undefined
  }
  const [claim, ...rest] = parseJsonWith(claimsSchema, output)?.claims ?? []
  return claim === undefined || rest.length > 0
    ? undefined
    : { taskId: claim.task, stage: claim.stage ?? undefined }
}
