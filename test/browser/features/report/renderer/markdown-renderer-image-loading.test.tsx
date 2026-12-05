import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { Markdown } from "../../../../../src/browser/features/report/renderer/markdown-renderer.tsx"
import { reportSectionsMarkdown } from "../../../../../src/browser/features/report/report-markdown.ts"
import type { FigureBlock } from "../../../../../src/shared/report/report-block.ts"
import { typedElement } from "../../../../typed-element.ts"

afterEach(() => {
  cleanup()
})

describe("Markdown（image の塊の画像の読み方）", () => {
  it("棚の画像は遅延して読み、寸法が分かる画像にだけ width と height が付く", () => {
    const image = (path: string): FigureBlock => ({
      kind: "image",
      path,
      caption: path,
      notes: [],
      fold: "",
      aside: "",
    })
    const text = reportSectionsMarkdown(
      [
        {
          heading: "",
          blocks: [image("架空/a.png"), image("架空/b.png")],
        },
      ],
      {
        kind: "shelved",
        toolUseId: "fictional-report",
        sizes: [{ path: "架空/a.png", width: 320, height: 180 }],
        unshelved: [],
      },
    )
    render(<Markdown text={text} />)

    const attributes = (caption: string) => {
      const element = typedElement(
        screen.getByRole("figure", { name: new RegExp(caption, "u") }).querySelector("img"),
        HTMLImageElement,
        caption,
      )
      return ["width", "height", "loading", "decoding"].map((name) => element.getAttribute(name))
    }
    expect(attributes("架空/a.png")).toEqual(["320", "180", "lazy", "async"])
    expect(attributes("架空/b.png")).toEqual([null, null, "lazy", "async"])
  })

  it("棚に無いと運ばれたパスの画像は img を出さず、最初から「画像を出せない」の札で描く", () => {
    const text = reportSectionsMarkdown(
      [
        {
          heading: "",
          blocks: [
            {
              kind: "image",
              path: "架空/missing.png",
              caption: "架空の置いていない画像",
              notes: [],
              fold: "",
              aside: "",
            },
          ],
        },
      ],
      {
        kind: "shelved",
        toolUseId: "fictional-report",
        sizes: [],
        unshelved: ["架空/missing.png"],
      },
    )
    const { container } = render(<Markdown text={text} />)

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
