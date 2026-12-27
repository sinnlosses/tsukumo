import { readdirSync, readFileSync } from "node:fs"

import { isMissingFileError } from "./missing-file-error.ts"

/** ファイルを読んだ結果。無い（ENOENT）ことと、あるのに読めない（権限が無い・ディレクトリなど）ことを分ける。 */
export type TextFileRead =
  | { readonly kind: "absent" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "read"; readonly content: string }

export function readTextFile(path: string): TextFileRead {
  try {
    return { kind: "read", content: readFileSync(path, "utf8") }
  } catch (error) {
    // 読めなかった理由は戻り値の種類で呼び出し側へ返す
    return isMissingFileError(error) ? { kind: "absent" } : { kind: "unreadable" }
  }
}

/** 読めなければ `undefined` を返す（無いこと自体はエラーではない読み取りに共通で使う）。 */
export function readOptionalFile(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8")
  } catch {
    // 無いこと自体はエラーではない読み取り
    return undefined
  }
}

export function readOptionalBinaryFile(path: string): Buffer | undefined {
  try {
    return readFileSync(path)
  } catch {
    // 無いこと自体はエラーではない読み取り
    return undefined
  }
}

/** ディレクトリの中の名前だけを読む。無い・読めないときは空。 */
export function readDirNames(dir: string): readonly string[] {
  try {
    return readdirSync(dir)
  } catch {
    // 読めないディレクトリは空として扱う
    return []
  }
}
