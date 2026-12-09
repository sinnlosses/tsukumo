import { commentNumberedSection } from "../../../../scripts/lint/lib/comment-numbered-section.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

testLintRule("comment-numbered-section", commentNumberedSection, {
  valid: [
    { name: "句で指す", code: "// docs/architecture.md「起動」を見る\nconst a = 1" },
    { name: "番号の無いファイル", code: "// README.md を読む\nconst a = 1" },
    { name: "数値", code: "// 0.66 倍に縮める\nconst a = 1" },
    { name: "規格の版", code: "// WCAG 2.1 の基準\nconst a = 1" },
    { name: "docs の前に字が続く", code: "// x/docs/a.md 4.2\nconst a = 1" },
    { name: "番号の後ろに字が続く", code: "// docs/architecture.md 4.2x\nconst a = 1" },
    { name: "文字列の中", code: 'const a = "// docs/architecture.md 4.2"' },
  ],
  invalid: [
    { name: "節の番号", code: "// docs/architecture.md 4.2 を見る\nconst a = 1", line: 1 },
    { name: "章", code: "// CLAUDE.md 3章\nconst a = 1", line: 1 },
    { name: "原則の番号", code: "// docs/coding-standards.md 原則2\nconst a = 1", line: 1 },
    {
      name: "バッククォートで囲んだパス",
      code: "// `docs/coding-standards/comment.md` 7章\nconst a = 1",
      line: 1,
    },
    { name: "README", code: "// README.md 2 を見る\nconst a = 1", line: 1 },
    {
      name: "JSDoc の2行目",
      code: "/**\n * docs/architecture.md 4.2 を見る\n */\nconst a = 1",
      line: 2,
    },
    { name: "行の途中のコメント", code: "const a = 1 // docs/architecture.md 4.2", line: 1 },
  ].map(({ line, ...example }) => ({
    ...example,
    errors: [{ messageId: "commentNumberedSection", line }],
  })),
})
