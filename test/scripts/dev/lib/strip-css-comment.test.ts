import { expect, test } from "vitest"

import { stripCssComment } from "../../../../scripts/dev/lib/strip-css-comment.ts"

test("ブロックコメントを落とし、文字列の中の /* は残す", () => {
  const stripped = stripCssComment(
    '/* 先頭 */\n.a { /* 中 */ content: "/* 文字列 */"; color: red }\n/* 末尾 */\n',
  )

  expect(stripped).not.toContain("先頭")
  expect(stripped).not.toContain("中 */")
  expect(stripped).not.toContain("末尾")
  expect(stripped).toContain('content: "/* 文字列 */"')
  expect(stripped).toContain("color: red")
})
