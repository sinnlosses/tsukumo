/* oxlint-disable unicorn/no-null -- RuleTester は fix が無いことを `output: null` で表す */
import { commentJsdocOpening } from "../../../../scripts/lint/lib/comment-jsdoc-opening.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("comment-jsdoc-opening", commentJsdocOpening, {
  valid: [
    { name: "/** だけの行で書き出す", code: "/**\n * 本文\n */\nconst a = 1" },
    { name: "1行の JSDoc", code: "/** 本文 */\nconst a = 1" },
    { name: "JSDoc でないブロックコメント", code: "/* 本文\n 続き */\nconst a = 1" },
    { name: "/** の後ろに空白が2つ", code: "/**  本文\n */\nconst a = 1" },
    { name: "行コメント", code: "// /** 本文\n// 続き\nconst a = 1" },
    { name: "テンプレートリテラルの中", code: "const a = `\n/** 本文\n * 続き\n */\n`" },
  ],
  invalid: [
    {
      name: "/** に続けて書き出す",
      code: "/** 本文\n * 続き\n */\nconst a = 1",
      line: 1,
      output: "/**\n * 本文\n * 続き\n */\nconst a = 1",
    },
    {
      name: "閉じが2行目",
      code: "/** 本文\n */\nconst a = 1",
      line: 1,
      output: "/**\n * 本文\n */\nconst a = 1",
    },
    {
      name: "字下げした JSDoc",
      code: "class A {\n  /** 本文\n   * 続き\n   */\n  b = 1\n}",
      line: 2,
      output: "class A {\n  /**\n   * 本文\n   * 続き\n   */\n  b = 1\n}",
    },
    {
      name: "行の途中で開く",
      code: "const a = 1 /** 本文\n * 続き */",
      line: 1,
      output: null,
    },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "commentJsdocOpening", line }],
  })),
})
