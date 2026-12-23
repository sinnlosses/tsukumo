// 要求やハブの並びに出てくるパスの先に、何があるかを調べる。

import { lstatSync, statSync } from "node:fs"

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    // 無い・読めないパスはディレクトリとして受けない
    return false
  }
}

/** 何かが置かれているか。指す先の無いシンボリックリンクも置かれているものとして数える。 */
export function pathExists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch {
    // 無い・読めないパスは置かれていないものとして扱う
    return false
  }
}
