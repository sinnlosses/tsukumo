import { describe, expect, test } from "vitest"

import { countDisplayValues } from "../../../scripts/document/display-value.ts"

const DECLARED = new Set(["--space-2", "--color-accent"])

describe("countDisplayValues", () => {
  test.each([
    { name: "px の整数と小数", text: "幅は 760px、線は 0.5px", expected: 2 },
    { name: "3・4・6・8 桁の16進の色", text: "#fff #FFFF #a1b2c3 #A1B2C3D4", expected: 4 },
    {
      name: "宣言済みのトークン名",
      text: "余白は `--space-2`、色は var(--color-accent)",
      expected: 2,
    },
    { name: "宣言の無い -- の語は数えない", text: "`--full` と `--space-9`", expected: 0 },
    { name: "値に見えない語は数えない", text: "px・12pxs・#12345・#ggg", expected: 0 },
    {
      name: "コードブロックの中も数える",
      text: "```css\n.a { gap: var(--space-2); width: 12px; color: #000; }\n```",
      expected: 3,
    },
  ])("$name", ({ text, expected }) => {
    expect(countDisplayValues(text, DECLARED)).toBe(expected)
  })
})
