import { describe, expect, it } from "vitest"

import { escapeInvisibleInStrings } from "../../../scripts/document/invisible-character.ts"

const ZWSP = String.fromCodePoint(0x200b)
const BOM = String.fromCodePoint(0xfeff)

describe("escapeInvisibleInStrings", () => {
  it("文字列・テンプレートの中の実体を、エスケープに替える", () => {
    const text = `const a = "x${ZWSP}y"\nconst b = \`p${BOM}q\${a}\`\n`

    expect(escapeInvisibleInStrings("a.ts", text)).toBe(
      'const a = "x\\u200by"\nconst b = `p\\ufeffq${a}`\n',
    )
  })

  it("文字列の外（コメント）の実体と、見えない文字のないソースは変えない", () => {
    const comment = `// ${ZWSP}\nconst a = 1\n`

    expect(escapeInvisibleInStrings("a.ts", comment)).toBe(comment)
    expect(escapeInvisibleInStrings("a.ts", "const a = 'b'\n")).toBe("const a = 'b'\n")
  })

  it("読めないソースは変えない", () => {
    const broken = `const = "${ZWSP}"`

    expect(escapeInvisibleInStrings("a.ts", broken)).toBe(broken)
  })
})
