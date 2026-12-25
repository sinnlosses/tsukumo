import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { Markdown } from "../../../../../src/browser/features/report/renderer/markdown-renderer.tsx"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"
import { captionedFigureMarkdown } from "../../../../fixture/report-markdown.ts"
import { typedElement } from "../../../../typed-element.ts"

beforeAll(async () => {
  await loadMarkdown()
})

beforeEach(() => {
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(null, { status: 404 })))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** 読み込みの失敗を起こし、原因を引き直して札に替わるまで待つ。 */
async function failImage(image?: Element | null): Promise<void> {
  await act(async () => {
    fireEvent.error(typedElement(image ?? null, HTMLImageElement, "画像"))
  })
}

const SHELF = { kind: "shelved", toolUseId: "fictional-report", sizes: [], unshelved: [] } as const

const AFTER_SRC = "/report-image/fictional-report/%E6%9E%B6%E7%A9%BA%2Fafter.png"

const PLAIN_IMAGE_MARKDOWN = captionedFigureMarkdown(
  '<img src="/report-image/fictional-report/%E6%9E%B6%E7%A9%BA.png" alt="">',
  "架空",
)

describe("Markdown（image の塊の画像）", () => {
  const MISSING_SELECTOR = 'span[role="img"].report-image-missing'

  function withPageToken(run: () => void): void {
    const before = window.location.href
    window.history.replaceState(null, "", "/?t=fictional-token")
    try {
      run()
    } finally {
      window.history.replaceState(null, "", before)
    }
  }

  it("棚の画像は起動トークンを付けて読み、説明の1行が図の名前になって alt では繰り返さない", () => {
    withPageToken(() => {
      const text = captionedFigureMarkdown(`<img src="${AFTER_SRC}" alt="">`, "架空の画面")
      const { container } = render(<Markdown text={text} />)

      const image = typedElement(
        container.querySelector("div.report-captioned > button img"),
        HTMLImageElement,
        "画像",
      )
      expect(image.getAttribute("src")).toBe(
        "/report-image/fictional-report/%E6%9E%B6%E7%A9%BA%2Fafter.png?t=fictional-token",
      )
      expect(image.alt).toBe("")
      expect(screen.getByRole("figure", { name: "図1 架空の画面" }).contains(image)).toBe(true)
    })
  })

  it("notes は画像の横に番号つきで並び、読めなかった画像でも札の横に並ぶ", async () => {
    const noteItems = [
      ["1", "架空の1つ目 <code>code</code>"],
      ["2", "架空の2つ目"],
    ]
      .map(
        ([number = "", note = ""]) =>
          `<li><span class="image-note-number" aria-hidden="true">${number}</span>` +
          `<span class="image-note-text">${note}</span></li>`,
      )
      .join("")
    const text = captionedFigureMarkdown(
      `<div class="image-notes"><img src="${AFTER_SRC}" alt=""><ol class="image-note-list">${noteItems}</ol></div>`,
      "架空の画面",
      { fit: false },
    )
    const { container } = render(<Markdown text={text} />)

    const notes = container.querySelector("div.report-image-notes")
    expect(notes?.querySelector("img")).not.toBeNull()
    const items = [...(notes?.querySelectorAll("ol > li") ?? [])]
    expect(items.map((item) => item.querySelector("[class*=number]")?.textContent)).toEqual([
      "1",
      "2",
    ])
    expect(items[0]?.querySelector("code")?.textContent).toBe("code")
    expect(items[1]?.textContent).toContain("架空の2つ目")

    await failImage(notes?.querySelector("img"))
    expect(container.querySelector(MISSING_SELECTOR)).not.toBeNull()
    expect(container.querySelectorAll("div.report-image-notes ol > li")).toHaveLength(2)
  })

  it("外部の URL・data:・ほかのパスの画像は img にならず「出せない」の札になる", () => {
    const { container } = render(
      <Markdown
        text={[
          '<img src="https://example.invalid/a.png" alt="外">',
          "![外](https://example.invalid/b.png)",
          "![手元](/tmp/a.png)",
          '<img src="data:image/png;base64,AAAA" alt="埋め込み">',
        ].join("\n\n")}
      />,
    )

    expect(container.querySelector("img")).toBeNull()
    expect(container.querySelectorAll(MISSING_SELECTOR)).toHaveLength(4)
    expect(container.innerHTML).not.toContain("example.invalid")
    expect(container.innerHTML).not.toContain("data:image")
  })

  it.each([
    {
      situation: "格納先に無い",
      answer: () => Promise.resolve(new Response(null, { status: 404 })),
      reason: "起こし直しなどで手放した",
    },
    {
      situation: "配れたのに描けない",
      answer: () => Promise.resolve(new Response(null, { status: 200 })),
      reason: "ファイルを読めない",
    },
    {
      situation: "取得できない",
      answer: () => Promise.reject(new TypeError("fictional")),
      reason: "ファイルを読めない",
    },
  ])("読み込みに失敗した画像が$situationなら札は「$reason」", async ({ answer, reason }) => {
    vi.stubGlobal("fetch", answer)
    const { container } = render(<Markdown text={PLAIN_IMAGE_MARKDOWN} />)

    await failImage(container.querySelector("img"))

    expect(container.querySelector("img")).toBeNull()
    const missing = container.querySelector(MISSING_SELECTOR)
    expect(missing?.getAttribute("aria-label")).toMatch(/^画像を出せない/u)
    expect(missing?.textContent).toContain("画像を出せない")
    expect(missing?.textContent).toContain(reason)
  })

  describe("前後の画像の見せ方", () => {
    function renderPair() {
      return renderDirectLeaf(
        {
          id: "b1",
          component: "Compare",
          title: "架空の前後",
          relation: "before-after",
          sides: [
            { heading: "", kind: "image", path: "架空/before.png" },
            { heading: "", kind: "image", path: "架空/after.png" },
          ],
          fold: "",
          aside: "",
        },
        SHELF,
        { ...PLAIN_LEAF_VALUE, captionNumber: { kind: "figure", ordinal: 1 } },
      )
    }

    function swapRoot(container: HTMLElement): HTMLElement {
      return typedElement(
        container.querySelector("div.report-compare-swap"),
        HTMLElement,
        "前後の包み",
      )
    }

    function button(container: HTMLElement, name: string): HTMLElement {
      const found = [...container.querySelectorAll("button")].find(
        (candidate) => (candidate.getAttribute("aria-label") ?? candidate.textContent) === name,
      )
      return typedElement(found ?? null, HTMLElement, name)
    }

    const VIEW_KEY = "tsukumo-compare-view:v1"

    function zoomButton(container: HTMLElement): HTMLElement {
      return typedElement(
        container.querySelector('button[aria-label="この画像を拡大"]'),
        HTMLElement,
        "大きな1枚",
      )
    }

    function expectPressed(container: HTMLElement, name: string, pressed: string): void {
      expect(button(container, name).getAttribute("aria-pressed")).toBe(pressed)
    }

    beforeEach(() => {
      localStorage.removeItem(VIEW_KEY)
    })

    afterEach(() => {
      localStorage.removeItem(VIEW_KEY)
    })

    it("並べるから始まり、「重ねて見る」「並べて見る」の口も入れ替える口も出さない", () => {
      const { container } = renderPair()
      const root = swapRoot(container)

      expect(root.dataset["view"]).toBe("side")
      expect(container.querySelectorAll('[role="group"][aria-label="見せ方"]')).toHaveLength(1)
      expectPressed(container, "並べる", "true")
      expectPressed(container, "切り替え", "false")
      expect(container.querySelectorAll("img")).toHaveLength(2)
      const names = [...container.querySelectorAll("button")].map((b) => b.textContent)
      expect(names).not.toContain("重ねて見る")
      expect(names).not.toContain("並べて見る")
    })

    it("止まれる要素は見た目の順に、見せ方の道具、画像の拡大の順で並ぶ", () => {
      const { container } = renderPair()
      const order = [...swapRoot(container).querySelectorAll("button")]

      expect(order[0]?.closest('[role="group"][aria-label="見せ方"]')).not.toBeNull()
      const zoomIndex = order.findIndex((candidate) => candidate === zoomButton(container))
      expect(zoomIndex).toBeGreaterThan(0)
    })

    it("切り替えでも止まれる要素は、見せ方の道具、大きな1枚、見本の順で並ぶ", () => {
      const { container } = renderPair()
      fireEvent.click(button(container, "切り替え"))
      const order = [...swapRoot(container).querySelectorAll("button")]

      const zoomIndex = order.findIndex((candidate) => candidate === zoomButton(container))
      const beforeIndex = order.findIndex((candidate) => candidate === button(container, "前"))
      const afterIndex = order.findIndex((candidate) => candidate === button(container, "後"))
      expect(zoomIndex).toBeGreaterThan(0)
      expect(beforeIndex).toBeGreaterThan(zoomIndex)
      expect(afterIndex).toBeGreaterThan(zoomIndex)
    })

    it("切り替えを選ぶと見本が前・後の2つ出て、見本を押すと見える側が即時に替わり aria-pressed が追従する", () => {
      const { container } = renderPair()
      const root = swapRoot(container)

      fireEvent.click(button(container, "切り替え"))
      expect(root.dataset["view"]).toBe("switch")
      expect(root.dataset["shown"]).toBe("before")
      expectPressed(container, "切り替え", "true")
      expectPressed(container, "前", "true")
      expectPressed(container, "後", "false")

      fireEvent.click(button(container, "後"))
      expect(root.dataset["shown"]).toBe("after")
      expectPressed(container, "前", "false")
      expectPressed(container, "後", "true")

      fireEvent.click(button(container, "前"))
      expect(root.dataset["shown"]).toBe("before")

      fireEvent.click(button(container, "並べる"))
      expect(root.dataset["view"]).toBe("side")
      expect(container.querySelectorAll("img")).toHaveLength(2)
    })

    it("切り替えで大きな1枚にフォーカスがあるときの Space で前と後がかわり、拡大は開かない", () => {
      const { container } = renderPair()
      const root = swapRoot(container)
      fireEvent.click(button(container, "切り替え"))

      fireEvent.keyDown(zoomButton(container), { key: " " })
      expect(root.dataset["shown"]).toBe("after")
      expectPressed(container, "後", "true")
      expect(document.querySelector('[role="dialog"]')).toBeNull()

      fireEvent.keyDown(zoomButton(container), { key: " " })
      expect(root.dataset["shown"]).toBe("before")
    })

    it("見本の Space は大きな1枚の入れかえに数えず、並べるの間は Space で替わらない", () => {
      const { container } = renderPair()
      const root = swapRoot(container)

      fireEvent.keyDown(zoomButton(container), { key: " " })
      expect(root.dataset["shown"]).toBe("before")

      fireEvent.click(button(container, "切り替え"))
      fireEvent.keyDown(button(container, "後"), { key: " " })
      expect(root.dataset["shown"]).toBe("before")
    })

    it("選んだ見せ方は覚え、描き直しても残る。壊れた値は並べるに落ちる", () => {
      const first = renderPair()
      fireEvent.click(button(first.container, "切り替え"))
      expect(localStorage.getItem(VIEW_KEY)).toBe("switch")
      first.unmount()

      const second = renderPair()
      expect(swapRoot(second.container).dataset["view"]).toBe("switch")
      expectPressed(second.container, "切り替え", "true")
      second.unmount()

      localStorage.setItem(VIEW_KEY, "stacked")
      const third = renderPair()
      expect(swapRoot(third.container).dataset["view"]).toBe("side")
    })

    it("画像が片方でも読めなければ2つ組も見本も出さない（切り替えを覚えていても並べる）", async () => {
      localStorage.setItem(VIEW_KEY, "switch")
      const { container } = renderPair()
      expect(container.querySelectorAll("button").length).toBeGreaterThan(0)

      await failImage(zoomButton(container).querySelector("img"))

      expect(container.querySelector(MISSING_SELECTOR)).not.toBeNull()
      expect(container.querySelector('[role="group"][aria-label="見せ方"]')).toBeNull()
      const names = [...container.querySelectorAll("button")].map((b) => b.textContent)
      expect(names).not.toContain("切り替え")
      expect(names).not.toContain("前")
      expect(swapRoot(container).dataset["view"]).toBe("side")
    })

    describe("押して大きく見る", () => {
      function zoomButtons(container: HTMLElement): HTMLElement[] {
        return [...container.querySelectorAll<HTMLElement>('button[aria-label="この画像を拡大"]')]
      }

      function pairPressed(dialog: HTMLElement, name: string): string | null {
        const found = [...dialog.querySelectorAll("button")].find(
          (candidate) => (candidate.getAttribute("aria-label") ?? candidate.textContent) === name,
        )
        return found?.getAttribute("aria-pressed") ?? null
      }

      function compareDialog(): HTMLElement {
        return typedElement(document.querySelector("dialog.compare-zoom"), HTMLElement, "前後の面")
      }

      it.each([
        { index: 1, shown: "後", other: "前" },
        { index: 0, shown: "前", other: "後" },
      ])(
        "$shown の画像を押すと $shown から前後の面が開き、塊の題を添える",
        ({ index, shown, other }) => {
          const { container } = renderPair()

          fireEvent.click(typedElement(zoomButtons(container)[index] ?? null, HTMLElement, shown))
          const dialog = compareDialog()
          expect(pairPressed(dialog, shown)).toBe("true")
          expect(pairPressed(dialog, other)).toBe("false")
          expect(dialog.textContent).toContain("図1")
          expect(dialog.textContent).toContain("架空の前後")
          expect(document.querySelector("dialog[aria-label='画像の拡大']")).toBeNull()
        },
      )

      it("切り替えでは、見せている側でなく押した画像の側から開く", () => {
        const { container } = renderPair()
        fireEvent.click(button(container, "切り替え"))
        fireEvent.click(button(container, "後"))

        fireEvent.click(typedElement(zoomButtons(container)[0] ?? null, HTMLElement, "前の画像"))

        expect(pairPressed(compareDialog(), "前")).toBe("true")
      })

      it("面を閉じると、押した画像のボタンにフォーカスが戻る", () => {
        const { container } = renderPair()
        const afterButton = typedElement(zoomButtons(container)[1] ?? null, HTMLElement, "後の画像")

        fireEvent.click(afterButton)
        fireEvent.click(
          typedElement(
            [...compareDialog().querySelectorAll("button")].find(
              (candidate) => candidate.getAttribute("aria-label") === "閉じる",
            ) ?? null,
            HTMLElement,
            "×",
          ),
        )

        expect(document.querySelector("dialog.compare-zoom")).toBeNull()
        expect(document.activeElement).toBe(afterButton)
      })

      it("画像が片方札になった塊では、読めた側は今の面（画像ごとの拡大）を開く", async () => {
        const { container } = renderPair()
        await failImage(container.querySelector("img"))

        fireEvent.click(typedElement(zoomButtons(container)[0] ?? null, HTMLElement, "読めた画像"))

        expect(document.querySelector("dialog[aria-label='画像の拡大']")).not.toBeNull()
        expect(document.querySelector("dialog.compare-zoom")).toBeNull()
      })
    })

    it("片方が画像でない前後には口を出さない", () => {
      const { container } = renderDirectLeaf(
        {
          id: "b1",
          component: "Compare",
          title: "",
          relation: "before-after",
          sides: [
            { heading: "", kind: "image", path: "架空/before.png" },
            { heading: "", kind: "points", points: ["架空"] },
          ],
          fold: "",
          aside: "",
        },
        SHELF,
      )

      expect(container.querySelector("div.report-compare-swap")).toBeNull()
      expect(container.querySelector('[role="group"][aria-label="見せ方"]')).toBeNull()
    })
  })

  describe("拡大", () => {
    const ZOOM_NAME = "この画像を拡大"

    function renderImage(): HTMLElement {
      return render(<Markdown text={PLAIN_IMAGE_MARKDOWN} />).container
    }

    function zoomButton(container: HTMLElement): HTMLElement {
      return typedElement(
        container.querySelector(`button[aria-label="${ZOOM_NAME}"]`),
        HTMLButtonElement,
        "拡大のボタン",
      )
    }

    it("押すと拡大の面が開き、拡大の絵は小さい方と同じ URL を読み、題の行の字を名前にする", () => {
      const container = renderImage()
      const small = typedElement(container.querySelector("img"), HTMLImageElement, "画像")

      fireEvent.click(zoomButton(container))

      const dialog = document.querySelector("dialog[aria-label='画像の拡大']")
      expect(dialog?.hasAttribute("open")).toBe(true)
      expect(dialog?.querySelector("img")?.getAttribute("src")).toBe(small.getAttribute("src"))
      expect(dialog?.querySelector("img")?.getAttribute("alt")).toBe("図1 架空")
    })

    it("「閉じる」で拡大の面が閉じる", () => {
      const container = renderImage()
      fireEvent.click(zoomButton(container))

      const close = typedElement(
        document.querySelector("dialog[aria-label='画像の拡大'] button[aria-label='Close']"),
        HTMLButtonElement,
        "閉じるボタン",
      )
      fireEvent.click(close)

      expect(document.querySelector("dialog[aria-label='画像の拡大']")).toBeNull()
    })

    it("読めなかった画像には拡大の入口が出ない", async () => {
      const container = renderImage()

      await failImage(container.querySelector("img"))

      expect(container.querySelector(`button[aria-label="${ZOOM_NAME}"]`)).toBeNull()
    })
  })
})

describe("Svg の部品の拡大", () => {
  const FIGURE_NAME = "この図を拡大"

  function renderSvg(): HTMLElement {
    return renderDirectLeaf({
      id: "s1",
      component: "Svg",
      title: "架空",
      width: 160,
      height: 720,
      shapes: [
        {
          kind: "rect",
          x: 1,
          y: 1,
          width: 10,
          height: 10,
          label: "架空",
          sub: "",
          emphasis: false,
          labelAt: "center",
          tone: "none",
        },
      ],
      legend: [],
      fold: "",
      aside: "",
    }).container
  }

  function svgFigure(): HTMLElement {
    return typedElement(
      renderSvg().querySelector(`[role="button"][aria-label="${FIGURE_NAME}"]`),
      HTMLElement,
      "押せる図",
    )
  }

  it("押せる図で、押すと拡大の面が開き、Esc 相当の閉じるで閉じる", () => {
    fireEvent.click(svgFigure())

    const dialog = document.querySelector("dialog[aria-label='画像の拡大']")
    expect(dialog?.querySelector("img")?.getAttribute("src")).toContain("data:image/svg+xml")

    fireEvent.click(
      typedElement(
        document.querySelector("dialog[aria-label='画像の拡大'] button[aria-label='Close']"),
        HTMLButtonElement,
        "閉じるボタン",
      ),
    )
    expect(document.querySelector("dialog[aria-label='画像の拡大']")).toBeNull()
  })

  it("Enter でも開く", () => {
    fireEvent.keyDown(svgFigure(), { key: "Enter" })

    expect(document.querySelector("dialog[aria-label='画像の拡大']")).not.toBeNull()
  })
})
