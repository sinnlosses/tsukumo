import { commentCallerList } from "../../../../scripts/lint/lib/comment-caller-list.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("comment-caller-list", commentCallerList, {
  valid: [
    { name: "理由として名前を1つ", code: "// `Foo` の制約で幅を固定する\nconst a = 1" },
    { name: "括弧の中が別の述語", code: "// 設定（`Foo` を読む）\nconst a = 1" },
    { name: "から読む", code: "// 素材（`Foo` から読む）\nconst a = 1" },
    { name: "半角の括弧", code: "// (`Foo` が使う)\nconst a = 1" },
    { name: "文字列の中", code: 'const a = "// （`Foo` が使う）"' },
  ],
  invalid: [
    { name: "が使う", code: "// 幅の上限（`Foo` が使う）\nconst a = 1", line: 1 },
    { name: "・で並べて が呼ぶ", code: "// 入口（`Foo`・`Bar` が呼ぶ）\nconst a = 1", line: 1 },
    {
      name: "と で並べて から呼び出す",
      code: "// （`Foo` と `Bar` から呼び出す）\nconst a = 1",
      line: 1,
    },
    { name: "に呼ばれる", code: "// （`Foo` に呼ばれる）\nconst a = 1", line: 1 },
    {
      name: "、と / で並べて に使われる",
      code: "// （`a`、`b`/`c` に使われる）\nconst a = 1",
      line: 1,
    },
    { name: "JSDoc の2行目", code: "/**\n * 入口（`Foo` が使う）\n */\nconst a = 1", line: 2 },
    { name: "行の途中のコメント", code: "const a = 1 // （`Foo` が使う）", line: 1 },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "commentCallerList", line }],
  })),
})
