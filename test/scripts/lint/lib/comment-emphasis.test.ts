import { commentEmphasis } from "../../../../scripts/lint/lib/comment-emphasis.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("comment-emphasis", commentEmphasis, {
  valid: [
    { name: "箇条書きの *", code: "// * 項目\nconst a = 1" },
    { name: "べき乗の演算子", code: "// 2 ** 3 を求める\nconst a = 1" },
    { name: "* だけの並び", code: "// ****\nconst a = 1" },
    { name: "1行の JSDoc", code: "/** 本文 */\nconst a = 1" },
    { name: "文字列の中", code: 'const a = "**強調**"' },
    { name: "テンプレートリテラルの中の行頭の **", code: "const a = `\n**強調**\n`" },
  ],
  invalid: [
    {
      name: "行コメント",
      code: "// **強調** する\nconst a = 1",
      line: 1,
      output: "// 強調 する\nconst a = 1",
    },
    {
      name: "ブロックコメント",
      code: "/* **強調** */\nconst a = 1",
      line: 1,
      output: "/* 強調 */\nconst a = 1",
    },
    {
      name: "JSDoc の2行目",
      code: "/**\n * **強調** する\n */\nconst a = 1",
      line: 2,
      output: "/**\n * 強調 する\n */\nconst a = 1",
    },
    {
      name: "1行に2つ",
      code: "// **甲** と **乙**\nconst a = 1",
      line: 1,
      output: "// 甲 と 乙\nconst a = 1",
    },
    {
      name: "行の途中のコメント",
      code: "const a = 1 // **強調**",
      line: 1,
      output: "const a = 1 // 強調",
    },
    {
      name: "JSX の中のコメント",
      code: "const a = <div>{/* **強調** */}</div>",
      filename: "a.tsx",
      line: 1,
      output: "const a = <div>{/* 強調 */}</div>",
    },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "commentEmphasis", line }],
  })),
})
