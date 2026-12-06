// 文書の本文にある表示の値（px・16進の色・宣言済みのカスタムプロパティ名）の記述を数える純粋関数。

const PIXEL = /\b\d+(?:\.\d+)?px\b/g
const HEX_COLOR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})\b/gi
const CUSTOM_PROPERTY = /--[a-z][a-z0-9-]*/g

/**
 * `text` にある表示の値の記述の件数。コードブロックの中も数える。
 * カスタムプロパティ名は `declaredProperties` にあるものだけを数える。
 */
export function countDisplayValues(text: string, declaredProperties: ReadonlySet<string>): number {
  const pixels = text.match(PIXEL)?.length ?? 0
  const colors = text.match(HEX_COLOR)?.length ?? 0
  const properties = (text.match(CUSTOM_PROPERTY) ?? []).filter((name) =>
    declaredProperties.has(name),
  ).length
  return pixels + colors + properties
}
