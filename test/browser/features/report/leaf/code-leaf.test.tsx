import { act, cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { newLeafHtml, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

type Mark = { lines: string; label: string }

type Fields = {
  language: string
  path: string
  source: string
  marks: Mark[]
  fold: string
  aside: string
}

function pair(overrides: Partial<Fields>) {
  const fields: Fields = {
    language: "ts",
    path: "",
    source: "const a = 1\nconst b = 2\n",
    marks: [],
    fold: "",
    aside: "",
    ...overrides,
  }
  return {
    block: { kind: "code", ...fields } as const,
    part: { id: "k1", component: "Code", ...fields } as const,
  }
}

const LONG_SOURCE = Array.from(
  { length: 30 },
  (_, index) => `const v${String(index)} = ${String(index)}`,
).join("\n")

describe("Code の部品", () => {
  it("パスは前後の空白を除いて帯の題に出し、言語が空でも原文を描く", () => {
    const container = renderLeaf({ language: "", path: "  src/架空 の 名前.ts  " })

    expect(screen.getByText("src/架空 の 名前.ts")).toBeDefined()
    expect(container.textContent).toContain("const a = 1")
  })

  it("原文の全行が textContent に残る", () => {
    const text = renderLeaf({ source: LONG_SOURCE }).textContent

    const missing = LONG_SOURCE.split("\n").filter((line) => !text.includes(line))
    expect(missing).toEqual([])
  })

  it("印の行の全部が印の行として残る", () => {
    const marks = [
      { lines: "1", label: "架空A" },
      { lines: "3", label: "架空B" },
    ]
    const { block, part } = pair({ marks, source: "const a = 1\nconst b = 2\nconst c = 3\n" })
    const fresh = newLeafHtml(block, part)

    expect(marks.filter((mark) => !fresh.includes(mark.label))).toEqual([])
  })
})

async function clickCopy(overrides: Partial<Fields>): Promise<string[]> {
  const written: string[] = []
  vi.stubGlobal("navigator", {
    clipboard: {
      writeText: (text: string) => {
        written.push(text)
        return Promise.resolve()
      },
    },
  })
  const container = renderLeaf(overrides)
  const button = container.querySelector("button")
  if (button === null) {
    throw new Error("写しボタンが無い")
  }
  await act(async () => {
    fireEvent.click(button)
    await Promise.resolve()
  })
  return written
}

function renderLeaf(overrides: Partial<Fields>): HTMLElement {
  return renderDirectLeaf(pair(overrides).part).container
}

describe("Code の写しボタン", () => {
  it("通常のコードは原文をそのまま写す", async () => {
    expect(await clickCopy({ source: "const a = 1\nconst b = 2\n" })).toEqual([
      "const a = 1\nconst b = 2",
    ])
  })

  it("shell の塊はコマンドの行だけを `$ ` を外して写す", async () => {
    expect(
      await clickCopy({ language: "bash", source: "$ pnpm run check\nok 1.2s\n$ echo done\n" }),
    ).toEqual(["pnpm run check\necho done"])
  })
})
