import { commentLinkInLine } from "../../../../scripts/lint/lib/comment-link-in-line.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("comment-link-in-line", commentLinkInLine, {
  valid: [
    { name: "JSDoc の中", code: "/** {@link foo} を見る */\nconst foo = 1" },
    { name: "複数行の JSDoc の中", code: "/**\n * {@link foo} を見る\n */\nconst foo = 1" },
    { name: "ブロックコメントの中", code: "/* {@link foo} */\nconst foo = 1" },
    { name: "linkcode", code: "// {@linkcode foo}\nconst foo = 1" },
    { name: "波括弧の無い @link", code: "// @link foo\nconst foo = 1" },
    { name: "文字列の中", code: 'const a = "// {@link foo}"' },
  ],
  invalid: [
    { name: "行コメント", code: "// {@link foo} を見る\nconst foo = 1", line: 1 },
    { name: "表示名つき", code: "// {@link foo|表示名}\nconst foo = 1", line: 1 },
    { name: "行の途中のコメント", code: "const foo = 1 // {@link foo}", line: 1 },
    { name: "2行目", code: "const foo = 1\n// 続きは {@link foo}", line: 2 },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "commentLinkInLine", line }],
  })),
})
