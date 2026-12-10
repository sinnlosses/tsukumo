// ファイルが書き換わったかを、中身を読まずに見分ける刻印を作る。

import { stat } from "node:fs/promises"

/** inode・大きさ・mtime のナノ秒をつないだ刻印。無い・読めないときは `absent`。 */
export async function fileStampOf(path: string): Promise<string> {
  try {
    const { ino, size, mtimeNs } = await stat(path, { bigint: true })
    return `${ino}:${size}:${mtimeNs}`
  } catch {
    // 無い・読めないファイルは1つの刻印に畳む（現れれば刻印が変わる）
    return "absent"
  }
}
