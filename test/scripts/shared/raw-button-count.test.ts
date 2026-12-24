import { describe, expect, it } from "vitest"

import { rawButtonTotal } from "../../../scripts/shared/raw-button-count.ts"

const countIn = (source: string): number => rawButtonTotal({ "browser/components/a.tsx": source })

describe("rawButtonTotal", () => {
  it("開きタグと自己終了タグを数える", () => {
    expect(countIn("const a = <div><button>a</button><button type='button' /></div>")).toBe(2)
  })

  it("コメントと文字列の中は数えない", () => {
    const source = [
      "// <button>",
      "/* <button> */",
      'const a = "<button>"',
      "const b = `<button>`",
      "const c = <p>{/* <button> */}</p>",
    ].join("\n")
    expect(countIn(source)).toBe(0)
  })

  it("名前が button でない部品は数えない", () => {
    expect(countIn("const a = <Button><buttons /></Button>")).toBe(0)
  })

  it("components/ui/ の下と tsx 以外を除く", () => {
    const source = "const a = <button />"
    expect(
      rawButtonTotal({
        "browser/components/foo.tsx": source,
        "browser/components/ui/bar.tsx": source,
        "browser/components/baz.ts": source,
        "core/qux.tsx": source,
      }),
    ).toBe(1)
  })
})
