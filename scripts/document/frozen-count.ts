// 凍結した件数の一覧（`const NAME = { "<キー>": N, … }`）を、実数まで下げる純粋関数。
// 下げるだけで、増える向きには書き換えない。0 件になった行は消す。

const KEY_VALUE_LINE = /^(\s*)(?:"([^"]+)"|([A-Za-z_][\w-]*)): (\d+),$/u

/**
 * `name` の宣言の波括弧の中の `"<キー>": N,` の行を、実数 `actual` より大きい行だけ実数へ下げる。
 * 実数が 0（`actual` に無い）の行は消す。宣言が無ければ throw する（登録の書き間違いを黙って通さない）。
 */
export function lowerFrozenCounts(
  text: string,
  name: string,
  actual: Readonly<Record<string, number>>,
): string {
  const lines = text.split("\n")
  const start = lines.findIndex((line) => new RegExp(`\\b${name}\\b.*= \\{$`, "u").test(line))
  if (start === -1) {
    throw new Error(`${name} の宣言が見つからない`)
  }
  const end = lines.findIndex((line, index) => index > start && line.startsWith("}"))
  if (end === -1) {
    throw new Error(`${name} の宣言の閉じが見つからない`)
  }
  const body = lines.slice(start + 1, end).flatMap((line) => {
    const match = KEY_VALUE_LINE.exec(line)
    if (match === null) {
      return [line]
    }
    const [, indent = "", quoted, bare, value = "0"] = match
    const key = quoted ?? bare ?? ""
    const next = Math.min(Number(value), actual[key] ?? 0)
    if (next === 0) {
      return []
    }
    return [`${indent}${quoted === undefined ? key : `"${key}"`}: ${String(next)},`]
  })
  return [...lines.slice(0, start + 1), ...body, ...lines.slice(end)].join("\n")
}
