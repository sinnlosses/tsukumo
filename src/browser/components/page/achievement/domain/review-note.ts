/** 空の日に振り返りを押せない理由。 */
export const EMPTY_DAY_REASON = "振り返る成果が無い"

export const EMPTY_DAY_NOTE = "この日に終えたタスクは無い。"
export const NO_DIARY_NOTE = "まだこの日の日記は無い。"
export const UNREADABLE_DIARY_NOTE = "この日の日記は読めなかった。"
/** 成果があって日記の無い今日に、日記の区画の空の枠へ置く誘いの2行。キャラクターの名前だけを差し込む地の文。 */
export function nudgeLinesOf(name: string): readonly [string, string] {
  return ["今日のページは、まだ白紙です。", `${name}と振り返ると、ここに今日の日記が書かれます。`]
}
export const WRITE_FAILED_NOTE = "日記を書けなかった。もう一度押すと書き直す。"

/** 終えたタスクの数の1行で、数がまだ取れていない間に置く値。 */
export const LOADING_VALUE = "…"
