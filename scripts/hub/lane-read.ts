// 同じリポジトリのレーンを `tw status --lanes` で読む。`tw` だけを呼び、時間の上限を持つ。

import { spawnSync } from "node:child_process"

import { isMissingFileError } from "../../src/server/adapter/lib/missing-file-error.ts"
import { type Lane, parseLanes } from "./lane-list.ts"

const LANES_TIMEOUT_MS = 5000

/** tw がそのリポジトリを知らないときに出す1行目。 */
const MISSING_LINE = "MISSING"

/**
 * `cwd`（リポジトリの作業ツリーのどれか1つ）で打つ。パスは書かれたまま返す。
 * tw が無い・tw がそのリポジトリを知らない（`MISSING`）ときはレーンが無い（空）。ほかの失敗・時間切れは読めない（undefined）。
 */
export function readLanes(cwd: string): readonly Lane[] | undefined {
  const result = spawnSync("tw", ["status", "--lanes"], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: LANES_TIMEOUT_MS,
  })
  if (isMissingFileError(result.error)) {
    return []
  }
  if (result.error === undefined && result.status === 0) {
    return parseLanes(result.stdout)
  }
  return result.stdout.split("\n")[0] === MISSING_LINE ? [] : undefined
}
