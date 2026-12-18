// ts・tsx の文字列・テンプレート・正規表現の中に実体で入った見えない文字（ゼロ幅スペースなど）を、`\uXXXX` のエスケープに替える純粋関数。

import { descendants, parseProgram, stringField } from "../dev/lib/ast-node.ts"

/** 見えない文字そのものを入力や期待値にしているファイル → 理由。エスケープへ替えず、実体のまま持つ。 */
export const INVISIBLE_ALLOWED_FILES: Readonly<Record<string, string>> = {
  "test/server/session-driver/core/message/sdk-message.test.ts":
    "ゼロ幅スペースと BOM を含む入力を正規化する検証",
  "test/shared/session/session-advance-speech.test.ts":
    "ゼロ幅スペースだけのセリフを空として扱う検証",
}

const INVISIBLE = /\u200b|\u200c|\u200d|\ufeff/u
const INVISIBLE_ALL = /\u200b|\u200c|\u200d|\ufeff/gu

/**
 * 文字列リテラル・テンプレートの文字列部分・正規表現リテラルの中の見えない文字を、エスケープに替える。
 * コメントや JSX の文字、読めないソースは触らない。
 */
export function escapeInvisibleInStrings(path: string, text: string): string {
  if (!INVISIBLE.test(text)) {
    return text
  }
  const program = parseProgram(path, text)
  if (program === undefined) {
    return text
  }
  const ranges = descendants(program)
    .filter((node) => ["Literal", "TemplateElement"].includes(stringField(node, "type") ?? ""))
    .flatMap((node) => {
      const start: unknown = Reflect.get(node, "start")
      const end: unknown = Reflect.get(node, "end")
      return typeof start === "number" && typeof end === "number" ? [{ start, end }] : []
    })
    .toSorted((a, b) => b.start - a.start)
  return ranges.reduce(
    (body, { start, end }) =>
      body.slice(0, start) +
      body.slice(start, end).replace(INVISIBLE_ALL, escapeOf) +
      body.slice(end),
    text,
  )
}

function escapeOf(char: string): string {
  return `\\u${(char.codePointAt(0) ?? 0).toString(16).padStart(4, "0")}`
}
