import { commentLinkTarget } from "../../../../scripts/lint/lib/comment-link-target.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("comment-link-target", commentLinkTarget, {
  valid: [
    { name: "宣言した名前", code: "/** {@link expanded} */\nconst expanded = true" },
    { name: "頭の識別子だけを見る", code: "/** {@link Foo.bar} */\nconst Foo = 1" },
    { name: "import() の形", code: '/** {@link import("./a.ts").B} */\nconst a = 1' },
    {
      name: "import した名前",
      code: 'import { Foo } from "foo"\n/** {@link Foo} */\nexport const a = Foo',
    },
    { name: "$ を含む名前", code: "/** {@link $foo} */\nconst $foo = 1" },
    { name: "表示名つき", code: "/** {@link Foo|表示名} */\nconst Foo = 1" },
    { name: "文字列の中", code: 'const a = "/** {@link Missing} */"' },
  ],
  invalid: [
    {
      name: "本文に現れない名前",
      code: "/** {@link Missing} */\nconst a = 1",
      errors: [{ line: 1, column: 4, data: { name: "Missing" } }],
    },
    {
      name: "頭の識別子が現れない",
      code: "/** {@link Foo.bar} */\nconst a = 1",
      errors: [{ line: 1, column: 4, data: { name: "Foo" } }],
    },
    {
      name: "行頭のコメントにだけ現れる",
      code: "/** {@link Only} */\n// Only\nconst a = 1",
      errors: [{ line: 1, column: 4, data: { name: "Only" } }],
    },
    {
      name: "行の途中のコメントにだけ現れる",
      code: "const a = 1 /* Only */\n/** {@link Only} */",
      errors: [{ line: 2, column: 4, data: { name: "Only" } }],
    },
    {
      name: "部分の語としてだけ現れる",
      code: "/** {@link Foo} */\nconst FooBar = 1",
      errors: [{ line: 1, column: 4, data: { name: "Foo" } }],
    },
    {
      name: "出現ごと",
      code: "/** {@link Missing} と {@link Missing} */\nconst a = 1",
      errors: [
        { line: 1, column: 4, data: { name: "Missing" } },
        { line: 1, column: 22, data: { name: "Missing" } },
      ],
    },
    {
      name: "行コメントの中",
      code: "// {@link Missing}\nconst a = 1",
      errors: [{ line: 1, column: 3, data: { name: "Missing" } }],
    },
    {
      name: "前の行に日本語",
      code: 'const a = "日本語"\n/** 前 {@link Missing} */',
      errors: [{ line: 2, column: 6, data: { name: "Missing" } }],
    },
  ].map(({ errors, ...example }) => ({
    ...example,
    errors: errors.map((error) => ({ messageId: "commentLinkTarget", ...error })),
  })),
})
