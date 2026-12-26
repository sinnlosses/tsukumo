// ファイルを途中の状態を見せずに丸ごと置き換える。
// ディレクトリは作らない。失敗は例外のまま投げ、握りつぶすかは呼び出し側が決める。

import { randomBytes } from "node:crypto"
import {
  lstatSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  // oxlint-disable-next-line tsukumo/write-file-sync-import -- writeFileAtomic の本体
  writeFileSync,
  type Dirent,
} from "node:fs"
import { join } from "node:path"

import { isMissingFileError } from "./missing-file-error.ts"

/** {@link tempPathOf} の名前（`<名前>.<16進12桁>.tmp`）。 */
const TEMP_NAME = /^.+\.[0-9a-f]{12}\.tmp$/

/** この時間より新しい一時の名前は、書き込み中かもしれないので消さない。 */
const STALE_TEMP_FILE_AGE_MS = 60_000

/** ホームの下を降りる深さの上限（キャラクターのパックの素材まで届く）。 */
const SWEEP_MAX_DEPTH = 4

/**
 * 同じディレクトリの一時ファイルへ書いてから rename する。失敗したら一時ファイルを消して投げ直す。
 * `path` が symlink のときは、リンク先の実体を置き換える（symlink は残る）。
 * `mode` は一時ファイルを作るときの権限（umask で削られる）。
 */
export function writeFileAtomic(path: string, content: string, mode = 0o666): void {
  const targetPath = resolveSymlinkTarget(path)
  const tempPath = tempPathOf(targetPath)
  try {
    writeFileSync(tempPath, content, { mode })
    renameSync(tempPath, targetPath)
  } catch (error) {
    rmSync(tempPath, { force: true })
    throw error
  }
}

/** `path` と同じディレクトリの一時の名前。ファイルにもディレクトリにも使え、残れば {@link sweepStaleTempFiles} が消す。 */
export function tempPathOf(path: string): string {
  return `${path}.${randomBytes(6).toString("hex")}.tmp`
}

/**
 * `root` の下に残った、一時の名前の古いファイルとディレクトリを消す（書き込みの途中でプロセスが死ぬと残る）。
 * 更新から {@link STALE_TEMP_FILE_AGE_MS} 以上たったものだけが対象で、symlink は辿らない。
 * 消せなかったものは次の起動に回し、投げない。
 */
export function sweepStaleTempFiles(root: string, nowMs: number): void {
  sweepDirectory(root, nowMs, 0)
}

function resolveSymlinkTarget(path: string): string {
  try {
    return lstatSync(path).isSymbolicLink() ? realpathSync(path) : path
  } catch (error) {
    if (isMissingFileError(error)) {
      return path
    }
    throw error
  }
}

function sweepDirectory(dir: string, nowMs: number, depth: number): void {
  const entries = readEntries(dir)
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (TEMP_NAME.test(entry.name) && (entry.isFile() || entry.isDirectory())) {
      removeIfStale(path, nowMs)
    } else if (entry.isDirectory() && depth < SWEEP_MAX_DEPTH) {
      sweepDirectory(path, nowMs, depth + 1)
    }
  }
}

function readEntries(dir: string): readonly Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch {
    // まだ無い・読めないディレクトリは、片付ける物が無いものとして扱う
    return []
  }
}

function removeIfStale(path: string, nowMs: number): void {
  try {
    if (nowMs - lstatSync(path).mtimeMs >= STALE_TEMP_FILE_AGE_MS) {
      rmSync(path, { force: true, recursive: true })
    }
  } catch {
    // 別のプロセスが先に消した・消せないものは、次の起動で拾う
  }
}
