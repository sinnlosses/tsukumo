import { commentSourceFileName } from "../../../../scripts/lint/lib/comment-source-file-name.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("comment-source-file-name", commentSourceFileName, {
  valid: [
    { name: "シンボルの名前で指す", code: "// `readConfig` だけが持つ\nconst a = 1" },
    { name: "型定義", code: "// lib.dom.d.ts の型に合わせる\nconst a = 1" },
    { name: "先頭が . の接尾辞", code: "// .test.ts で終わるファイルを読む\nconst a = 1" },
    { name: "例のパス foo", code: "// src/foo.ts のような形\nconst a = 1" },
    { name: "例のパス bar の .tsx", code: "// bar.tsx を渡す\nconst a = 1" },
    { name: "例のパス baz", code: "// a/baz.ts を渡す\nconst a = 1" },
    { name: "node のあとのスクリプト", code: "// node scripts/dev/check.ts を打つ\nconst a = 1" },
    { name: "pnpm のあとのスクリプト", code: "// pnpm scripts/a.ts を打つ\nconst a = 1" },
    { name: "pnpm run のあとのスクリプト", code: "// pnpm run scripts/a.ts を打つ\nconst a = 1" },
    { name: "「」の中", code: "// 「src/a.ts の扱い」の句を引く\nconst a = 1" },
    { name: "拡張子が .ts の後ろに続く", code: "// 写しは a.ts.snap に出る\nconst a = 1" },
    { name: "拡張子が .js", code: "// a.js を読む\nconst a = 1" },
    { name: "文字列の中", code: 'const a = "// src/a.ts"' },
    { name: "テンプレートリテラルの中の行頭の //", code: "const a = `\n// src/a.ts\n`" },
    {
      name: "test/architecture/ の下",
      code: "// src/a.ts を読む\nconst a = 1",
      filename: "test/architecture/a.test.ts",
    },
  ],
  invalid: [
    {
      name: "行コメントのパス",
      code: "// src/server/core/config.ts を見る\nconst a = 1",
      errors: [{ line: 1, column: 3, data: { name: "src/server/core/config.ts" } }],
    },
    {
      name: "ディレクトリの無いファイル名",
      code: "// config.ts を見る\nconst a = 1",
      errors: [{ line: 1, column: 3, data: { name: "config.ts" } }],
    },
    {
      name: "相対パス",
      code: "// ../a/b.tsx を見る\nconst a = 1",
      errors: [{ line: 1, column: 3, data: { name: "../a/b.tsx" } }],
    },
    {
      name: "1行に2つ",
      code: "// a.ts と b.ts\nconst a = 1",
      errors: [
        { line: 1, column: 3, data: { name: "a.ts" } },
        { line: 1, column: 10, data: { name: "b.ts" } },
      ],
    },
    {
      name: "JSDoc の2行目",
      code: "/**\n * src/a.ts を見る\n */\nconst a = 1",
      errors: [{ line: 2, column: 3, data: { name: "src/a.ts" } }],
    },
    {
      name: "行の途中のコメント",
      code: "const a = 1 // src/a.ts を見る",
      errors: [{ line: 1, column: 15, data: { name: "src/a.ts" } }],
    },
    {
      name: "JSX の中のコメント",
      code: "const a = <div>{/* src/a.tsx */}</div>",
      filename: "a.tsx",
      errors: [{ line: 1, column: 19, data: { name: "src/a.tsx" } }],
    },
    {
      name: "「」を閉じたあと",
      code: "// 「句」と src/a.ts\nconst a = 1",
      errors: [{ line: 1, column: 8, data: { name: "src/a.ts" } }],
    },
    {
      name: "test/architecture/ の外の test/",
      code: "// src/a.ts を読む\nconst a = 1",
      filename: "test/scripts/a.test.ts",
      errors: [{ line: 1, column: 3, data: { name: "src/a.ts" } }],
    },
    {
      name: "手書きの型定義のファイル",
      code: "// src/a.ts に合わせる\ndeclare const a: number",
      filename: "src/types/a.d.ts",
      errors: [{ line: 1, column: 3, data: { name: "src/a.ts" } }],
    },
  ].map(({ errors, ...example }) => ({
    ...example,
    errors: errors.map((error) => ({ messageId: "commentSourceFileName", ...error })),
  })),
})
