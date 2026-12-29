import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  CodeFence,
  Markdown,
} from "../../../../../src/browser/features/report/renderer/markdown-renderer.tsx"
import { marksToken } from "../../../../../src/shared/report/code-mark.ts"
import { UNREADABLE_FILE_EXCERPT } from "../../../../../src/shared/repository/file-excerpt.ts"
import { stubIntersectionObserver } from "../../../../fixture/intersection.ts"
import { stubRepositoryFileLink } from "../../../../fixture/repository-file-link.tsx"
import { typedElement } from "../../../../typed-element.ts"

// jsdom には canvas が無く、色のトークンも解けない。
vi.mock("../../../../../src/browser/features/report/renderer/theme-color.ts", () => ({
  resolveColor: () => "rgb(0, 0, 0)",
  resolveHex: () => "#000000",
  resolveHexOver: () => "#000000",
}))

beforeEach(() => {
  stubIntersectionObserver(true)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** CodeBlock の行の器（行番号は `data-line`）。 */
function codeRows(container: HTMLElement): readonly Element[] {
  return [...container.querySelectorAll("pre [data-line]")]
}

/** CodeBlock の頭の帯の字（ファイル名と言語名）。 */
function codeTitle(container: HTMLElement): Element | null {
  return container.querySelector("pre > div:not(:has([data-line]))")
}

/** コードの段より前に帯があるか。帯の無い塊では、操作の場所がコードの段より後ろに来る。 */
function hasHeader(container: HTMLElement): boolean {
  return container.querySelector("pre > div:first-child:not(:has([data-line]))") !== null
}

/** 行の中に置いた写すボタン。 */
function rowButton(row?: Element): HTMLButtonElement | null {
  return row?.querySelector("button") ?? null
}

/** `navigator.clipboard` は happy-dom に無いので、写した字だけ拾う偽物に差し替える。 */
function stubClipboardWriteText(): { readonly calls: string[] } {
  const calls: string[] = []
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: (text: string) => Promise.resolve(calls.push(text)).then(() => {}) },
    configurable: true,
  })
  return { calls }
}

async function clickButton(button: Element | null, name: string): Promise<void> {
  const target = typedElement(button, HTMLButtonElement, name)
  await act(async () => {
    fireEvent.click(target)
    await Promise.resolve()
  })
}

describe("Markdown（unified への置き換えが求める記法）", () => {
  it("MermaidBlock は失敗したら mermaid のエラー図を描かず、コードとエラー文を出す", async () => {
    // この環境（happy-dom。実際のネットワークが無い）では同梱スクリプトの読み込み自体が失敗する。
    // mermaid のグローバルを差し替えて構文エラーを再現する代わりに、この自然に起きる失敗を
    // 「壊れたときの経路」として検証する（読み込み失敗も構文エラーも MermaidBlock は同じ catch
    // で受け止める設計のため）。
    const { container } = render(<Markdown text={"```mermaid\nflowchart TD\nA --> B\n```"} />)

    await waitFor(() => {
      expect(container.querySelector(".mermaid-broken")).not.toBeNull()
    })

    // mermaid 自身のエラー図（図の枠の中身が書き換わる形）ではなく、専用の表示に替わる。
    expect(container.querySelector("pre.mermaid-figure")).toBeNull()
    const broken = container.querySelector(".mermaid-broken")
    expect(broken).not.toBeNull()
    // (b) 元のコードがそのまま読める。
    expect(broken?.querySelector("pre > code")?.textContent).toContain("flowchart TD")
    // (c) エラー文が出ている。
    const errorText = container.querySelector(".mermaid-error")?.textContent
    expect(errorText).toBeTruthy()
  })

  it("```diff の足した行・消した行は、対が無くても行の器に追加・削除の印が付き、字は原文のまま", () => {
    const { container } = render(<Markdown text={"```diff\n-a\n-b\n+c\n d\n```"} />)

    const rows = codeRows(container)
    expect(rows.map((row) => row.getAttribute("data-diff"))).toEqual([
      "removed",
      "removed",
      "added",
      null,
    ])
    expect(rows.map((row) => row.textContent)).toEqual(["-a", "-b", "+c", " d"])
  })

  it("フェンスに書いたファイル名がブロックの頭の帯に出る", () => {
    // 言語名のあとのファイル名は mdast では `code` の `data.meta` に入り、rehype-raw が
    // 木を書き出して読み直す時点で落ちる。属性へ移す `rehypeCodeFileName` とサニタイザの
    // 許可（`code`）が両方効いていないと、ここでラベルが出ない。
    const { container } = render(<Markdown text={"```diff .tw/tasks.json\n-  1\n+  2\n```"} />)

    expect(codeTitle(container)?.textContent).toContain(".tw/tasks.json")
    expect(codeRows(container).map((row) => row.textContent)).toContain("+  2")
  })

  it("info の末尾の marks= の語はファイル名に混ざらず、印の行として描かれる", () => {
    const marks = [{ lines: "1", label: "架空の印" }]
    const token = `marks=${marksToken(marks)}`
    const { container } = render(<Markdown text={`\`\`\`ts src/a.ts ${token}\na\nb\n\`\`\``} />)

    const title = codeTitle(container)?.textContent
    expect(title).toContain("src/a.ts")
    expect(title).not.toContain("marks=")
    const [first, second] = codeRows(container)
    expect(first?.className).not.toBe(second?.className)
    expect(first?.getAttribute("data-line-label")).toBe("1 行 架空の印")
  })

  it("ファイル名は文字として出る（HTML として解釈しない）", () => {
    const { container } = render(<Markdown text={"```diff <b>src/foo.ts</b>\n-a\n+b\n```"} />)

    const title = codeTitle(container)
    expect(title?.textContent).toContain("<b>src/foo.ts</b>")
    expect(title?.querySelector("b")).toBeNull()
  })
})

describe("Markdown（code の marks）", () => {
  const lines = (count: number): string[] =>
    Array.from(
      { length: count },
      (_, index) => `const v${String(index + 1)} = ${String(index + 1)}`,
    )
  const fenceWith = (
    sourceLines: readonly string[],
    marks: readonly { lines: string; label: string }[],
  ): string => `\`\`\`ts marks=${marksToken(marks)}\n${sourceLines.join("\n")}\n\`\`\``

  it("印の行だけに印の地が付き、ラベルは行の範囲を添えて印の先頭の行だけに出る", () => {
    const { container } = render(
      <Markdown text={fenceWith(lines(6), [{ lines: "2-3", label: "架空の印" }])} />,
    )

    const rows = codeRows(container)
    expect(rows).toHaveLength(6)
    const plain = rows[0]?.className
    expect(rows.map((row) => row.className !== plain)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ])
    expect(rows[0]?.textContent).toBe("const v1 = 1")
    expect(container.querySelector("[role='list']")).toBeNull()
    expect(rows.map((row) => row.getAttribute("data-line-label"))).toEqual([
      null,
      "2–3 行 架空の印",
      null,
      null,
      null,
      null,
    ])
  })

  it("始まりの行が分かる塊も、印の地は塊の中の行に付き、ラベルは行番号の列と同じ数で出る", async () => {
    const stub = stubRepositoryFileLink(["src/fictional.ts"], UNREADABLE_FILE_EXCERPT, {
      kind: "line",
      startLine: 10,
    })
    try {
      const { container } = render(
        stub.wrap(
          <CodeFence
            language="ts"
            path="src/fictional.ts"
            marks={[{ lines: "2", label: "架空の印" }]}
            source={lines(4).join("\n")}
            lineDiff={undefined}
          />,
        ),
      )

      await waitFor(() => {
        expect(codeRows(container)[0]?.getAttribute("data-line")).toBe("10")
      })
      const rows = codeRows(container)
      const plain = rows[0]?.className
      expect(rows.map((row) => row.className !== plain)).toEqual([false, true, false, false])
      expect(rows[1]?.getAttribute("data-line")).toBe("11")
      expect(rows[1]?.getAttribute("data-line-label")).toBe("11 行 架空の印")
      expect(container.querySelector("[role='list']")).toBeNull()
    } finally {
      stub.restore()
    }
  })

  it("印のある長い塊も畳まず全行を出し、コピーは全文を写す", async () => {
    const { calls } = stubClipboardWriteText()
    const source = lines(40)
    const { container } = render(
      <Markdown text={fenceWith(source, [{ lines: "1", label: "架空の印" }])} />,
    )

    expect(codeRows(container)).toHaveLength(40)
    await clickButton(container.querySelector("pre button"), "コピーのボタン")

    expect(calls).toEqual([source.join("\n")])
  })
})

describe("Markdown（shell の塊）", () => {
  const copiedText = async (text: string): Promise<string[]> => {
    const { calls } = stubClipboardWriteText()
    const { container } = render(<Markdown text={text} />)
    await clickButton(container.querySelector("pre button"), "コピーのボタン")
    return calls
  }

  it("コピーはコマンドの行だけを `$ ` を外して写す", async () => {
    expect(await copiedText("```bash\n$ pnpm run check\ntypecheck ok\n$ pwd\n/tmp\n```")).toEqual([
      "pnpm run check\npwd",
    ])
  })

  it.each([
    ["shell でない言語の `$ ` 始まり", "```ts\n$ not a command\nout\n```", "$ not a command\nout"],
    ["言語なしの `$ ` 始まり", "```\n$ not a command\nout\n```", "$ not a command\nout"],
    ["コマンドが 1 行も無い shell の塊", "```bash\nls -la\ncd /tmp\n```", "ls -la\ncd /tmp"],
  ])("%sは分けず、全文を写す", async (_name, text, copied) => {
    expect(await copiedText(text)).toEqual([copied])
  })

  it("行の写すボタンは、続きの行をまとめた1つのコマンドだけを写す", async () => {
    const { calls } = stubClipboardWriteText()
    const { container } = render(
      <Markdown text={"```bash\npnpm install\npnpm run \\\n  build\npnpm test\n```"} />,
    )

    await clickButton(rowButton(codeRows(container)[1]), "2行目のボタン")
    await clickButton(rowButton(codeRows(container)[3]), "4行目のボタン")

    expect(calls).toEqual(["pnpm run \\\n  build", "pnpm test"])
    expect(rowButton(codeRows(container)[2])).toBeNull()
  })

  it("行の写すボタンは、そのコマンドのどの行に触れても見え、離すと隠れる。指では離しても残る", () => {
    const { container } = render(
      <Markdown text={"```bash\npnpm run \\\n  build\npnpm test\n```"} />,
    )
    const [first, continued, last] = codeRows(container)
    const block = typedElement(container.querySelector("pre"), HTMLElement, "塊")
    const shown = (): readonly (string | null)[] =>
      [...container.querySelectorAll("[data-shown]")].map((box) => box.getAttribute("data-shown"))
    expect(shown()).toEqual(["false", "false"])

    fireEvent.pointerOver(typedElement(continued ?? null, HTMLElement, "続きの行"))
    expect(shown()).toEqual(["true", "false"])
    fireEvent.pointerOver(typedElement(rowButton(first), HTMLButtonElement, "見えたボタン"))
    expect(shown()).toEqual(["true", "false"])
    fireEvent(block, new PointerEvent("pointerleave", { pointerType: "mouse" }))
    expect(shown()).toEqual(["false", "false"])

    fireEvent.pointerOver(typedElement(last ?? null, HTMLElement, "最後の行"))
    fireEvent(block, new PointerEvent("pointerleave", { pointerType: "touch" }))
    expect(shown()).toEqual(["false", "true"])
  })

  it.each([
    ["shell でない言語", "```ts\nconst a = 1\nconst b = 2\n```"],
    ["1行だけの shell", "```bash\npnpm install\n```"],
  ])("%sの行には写すボタンを置かない", (_name, text) => {
    const { container } = render(<Markdown text={text} />)

    expect(
      codeRows(container)
        .map(rowButton)
        .filter((button) => button !== null),
    ).toEqual([])
    expect(container.querySelectorAll("pre button")).toHaveLength(1)
  })
})

describe("Markdown（1行だけの塊）", () => {
  it.each([
    ["shell", "```bash\npnpm install\n```", "bash のコード"],
    ["diff", "```diff\n+a\n```", "diff のコード"],
    ["言語なし", "```\n架空の1行\n```", "コード"],
  ])("%sは帯を出さず、言語名を読み上げの名前に残す", (_name, text, label) => {
    const { container } = render(<Markdown text={text} />)

    expect(hasHeader(container)).toBe(false)
    expect(container.querySelector("pre")?.getAttribute("aria-label")).toBe(label)
  })

  it.each([
    ["パスのある塊", "```ts src/a.ts\nconst a = 1\n```"],
    ["印のある塊", `\`\`\`ts marks=${marksToken([{ lines: "1", label: "架空の印" }])}\na\n\`\`\``],
    ["方向の制御文字を含む塊", `\`\`\`ts\na${String.fromCodePoint(0x202e)}b\n\`\`\``],
    ["2行以上の塊", "```ts\na\nb\n```"],
  ])("%sは帯を出す", (_name, text) => {
    const { container } = render(<Markdown text={text} />)

    expect(hasHeader(container)).toBe(true)
  })
})

describe("Markdown（方向の制御文字を含む塊）", () => {
  // 整形が制御文字の実体へ戻さないよう、コードポイントの番号から作る。
  const RLO = String.fromCodePoint(0x202e)
  const LRI = String.fromCodePoint(0x2066)
  const PDI = String.fromCodePoint(0x2069)
  const TROJAN = `if (accessLevel != "user${RLO} ${LRI}// Check if admin${PDI} ${LRI}") {`

  it("制御文字を番号つきの印にして論理の順で描き、個数の警告を出す", () => {
    const { container } = render(<Markdown text={`\`\`\`ts\n${TROJAN}\n\`\`\``} />)

    expect(codeRows(container)[0]?.textContent).toBe(
      'if (accessLevel != "user⟦U+202E⟧ ⟦U+2066⟧// Check if admin⟦U+2069⟧ ⟦U+2066⟧") {',
    )
    expect(container.querySelector("[role='alert']")?.textContent).toContain("4 個")
  })

  it("前後の見比べの片側（lineDiff あり）でも印で描き、警告の個数は元の字で数える", () => {
    const { container } = render(
      <CodeFence
        language="ts"
        path=""
        marks={[]}
        source={`a${RLO}b`}
        lineDiff={{ side: "after", lines: [{ kind: "line", index: 0, change: "added" }] }}
      />,
    )

    expect(container.querySelector("pre code")?.textContent).toContain("a⟦U+202E⟧b")
    expect(container.querySelectorAll("[role='alert']")).toHaveLength(1)
    expect(container.querySelector("[role='alert']")?.textContent).toContain("1 個")
  })

  it("制御文字の無い塊には警告を出さない", () => {
    const { container } = render(<Markdown text={"```ts\nconst v = 1\n```"} />)

    expect(container.querySelector("[role='alert']")).toBeNull()
  })

  it("写すボタンは印に替えた字を写す", async () => {
    const { calls } = stubClipboardWriteText()
    const { container } = render(<Markdown text={`\`\`\`ts\na${RLO}b\n\`\`\``} />)

    await clickButton(container.querySelector("pre button"), "コピーのボタン")

    expect(calls).toEqual(["a⟦U+202E⟧b"])
  })

  it("始まりの行の照合には元の字を渡す", async () => {
    const stub = stubRepositoryFileLink(["src/fictional.ts"], UNREADABLE_FILE_EXCERPT, {
      kind: "line",
      startLine: 5,
    })
    try {
      render(
        stub.wrap(
          <CodeFence
            language="ts"
            path="src/fictional.ts"
            marks={[]}
            source={`a${RLO}b`}
            lineDiff={undefined}
          />,
        ),
      )

      await waitFor(() => {
        expect(stub.codeBlockStartRequests).toEqual([
          { path: "src/fictional.ts", language: "ts", source: `a${RLO}b` },
        ])
      })
    } finally {
      stub.restore()
    }
  })
})

describe("Markdown（図の言語のフェンス）", () => {
  it("mermaid / chart のフェンスは CodeBlock にもコピーのボタンにもしない（図・グラフの入れ物になるため）", () => {
    const { container } = render(<Markdown text={"```chart\n{}\n```"} />)

    expect(container.querySelector("pre [data-line]")).toBeNull()
    expect(container.querySelector("button")).toBeNull()
  })
})
