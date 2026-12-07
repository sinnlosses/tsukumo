import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Markdown } from "../../../../../src/browser/features/report/renderer/markdown-renderer.tsx"
import { captionedFigureMarkdown } from "../../../../fixture/report-markdown.ts"
import { typedElement } from "../../../../typed-element.ts"

afterEach(() => {
  cleanup()
})

describe("Markdown（画像の読み方）", () => {
  it("棚の画像は遅延して読み、寸法が分かる画像にだけ width と height が付く", () => {
    const text = [
      captionedFigureMarkdown(
        '<img src="/report-image/fictional-report/a.png" width="320" height="180" alt="">',
        "架空の甲の画面",
      ),
      captionedFigureMarkdown(
        '<img src="/report-image/fictional-report/b.png" alt="">',
        "架空の乙の画面",
        { ordinal: 2 },
      ),
    ].join("\n\n")
    render(<Markdown text={text} />)

    const attributes = (caption: string) => {
      const element = typedElement(
        screen.getByRole("figure", { name: new RegExp(caption, "u") }).querySelector("img"),
        HTMLImageElement,
        caption,
      )
      return ["width", "height", "loading", "decoding"].map((name) => element.getAttribute(name))
    }
    expect(attributes("架空の甲の画面")).toEqual(["320", "180", "lazy", "async"])
    expect(attributes("架空の乙の画面")).toEqual([null, null, "lazy", "async"])
  })

  it("src の無い画像は img を出さず、最初から「画像を出せない」の札で描く", () => {
    const { container } = render(
      <Markdown text={captionedFigureMarkdown('<img alt="">', "架空の置いていない画像")} />,
    )

    expect(container.querySelector("img")).toBeNull()
    const label = typedElement(
      container.querySelector('[role="img"]'),
      HTMLElement,
      "画像を出せない札",
    )
    expect(label.getAttribute("aria-label")).toMatch(/^画像を出せない/u)
    expect(screen.getByRole("figure", { name: /架空の置いていない画像/u })).toBeDefined()
  })
})
