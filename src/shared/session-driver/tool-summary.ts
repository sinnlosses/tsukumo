// ツール名＋入力を、画面に出してよい1行の要約にする。入力の全文は返さない。

import { clipWithEllipsis } from "../utils/clip-text.ts"
import { toolSummaryField } from "./tool-summary-field.ts"

/** ツール入力の要約に出す1行の長さの上限（目安）。 */
const MAX_TOOL_SUMMARY_LENGTH = 120

/** `cd` に渡すパス1語（二重引用符・単引用符・引用符なし）。 */
const CD_PATH = String.raw`(?:"(?:\\.|[^"\\])*"|'[^']*'|(?:\\.|[^\s;&|"'\\])+)`

/** コマンドの先頭に続く `cd <パス> &&`。後ろに本体が残るときだけ当たる。 */
const LEADING_CD = new RegExp(String.raw`^(?:\s*cd\s+${CD_PATH}\s*&&\s*)+(?=\S)`)

/**
 * ツール名＋入力を、画面に出してよい1行の要約にする。入力がオブジェクトの形でないときは空文字。
 * どの欄を読むかは `toolSummaryField` の1箇所で決める。
 * `leadingCd` が `drop` なら、コマンドの先頭の `cd <パス> &&` を外す。実行する場所が判断の材料になる
 * 許可のお伺いは `keep` にする。
 * 欄が `file_path` で `cwd`（その手順を実行したエージェントの作業ディレクトリ）があれば、その下のパスは基準を外した相対パスにする。
 * 要約は空白を保って組まれることもあるので、改行を残すと1行に収まらない。
 */
export function summarizeToolInput(
  toolName: string,
  input: unknown,
  leadingCd: "drop" | "keep",
  cwd?: string,
): string {
  const picked = toolSummaryField(toolName, input)
  const text =
    picked === undefined
      ? ""
      : picked.field === "file_path" && cwd !== undefined
        ? relativeToCwd(picked.value, cwd)
        : picked.field === "command" && leadingCd === "drop"
          ? picked.value.replace(LEADING_CD, "")
          : picked.value
  return clipWithEllipsis(text.replaceAll(/\s*[\r\n]+\s*/g, " "), MAX_TOOL_SUMMARY_LENGTH)
}

/**
 * ツール名＋入力から、要約と同じ欄の値を切り詰めずに返す（帯の「いまの作業」の一覧の「実行中の手順の全文」に使う）。
 * 入力がオブジェクトの形でない・欄が見つからないときは空文字。
 */
export function toolInputText(toolName: string, input: unknown): string {
  return toolSummaryField(toolName, input)?.value ?? ""
}

/** 基準の下のパスは基準を外した相対パス、基準そのものと基準の外はそのまま。 */
function relativeToCwd(path: string, cwd: string): string {
  const prefix = `${cwd.endsWith("/") ? cwd.slice(0, -1) : cwd}/`
  return path.startsWith(prefix) && path.length > prefix.length ? path.slice(prefix.length) : path
}
