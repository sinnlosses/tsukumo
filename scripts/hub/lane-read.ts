// 同じリポジトリのレーンを `tw status --lanes` で読む。`tw` だけを呼び、時間の上限を持つ。

import { execFileSync } from "node:child_process"

import { type Lane, parseLanes } from "./lane-list.ts"

const LANES_TIMEOUT_MS = 5000

/**
 * `cwd`（リポジトリの作業ツリーのどれか1つ）で打つ。パスは書かれたまま返す。
 * tw が無い・失敗・時間切れは空（レーンを親の無い作業ツリーとして並べる）。
 */
export function readLanes(cwd: string): readonly Lane[] {
  try {
    const output = execFileSync("tw", ["status", "--lanes"], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: LANES_TIMEOUT_MS,
    })
    return parseLanes(output)
  } catch {
    return []
  }
}
