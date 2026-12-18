import { expect } from "@playwright/test"
import type { Page } from "playwright-core"

import { MIN_FONT_SIZE } from "../../scripts/capture/lib/minimum-font-size.ts"

// 会話の画面の押せるもの・字を走査して、寸法・名前・字の大きさ・コントラストの下限を割るものを返す。
// キャラクターの領域は背景画像の上の字なので走査しない。

export type ReadabilityReport = {
  readonly smallTargets: readonly string[]
  readonly unnamedControls: readonly string[]
  readonly smallText: readonly string[]
  readonly lowContrastText: readonly string[]
}

export async function scanReadability(page: Page): Promise<ReadabilityReport> {
  // 時計を止めてあるので、色の遷移が途中のまま止まり、遷移の途中の色を測ってしまう。
  await page.addStyleTag({
    content: "*, *::before, *::after { transition: none !important; animation: none !important; }",
  })
  return page.evaluate((MIN_FONT: number) => {
    const ROOTS =
      '[data-region="main"], [data-region="sidebar"], [data-region="dispatch"], nav[aria-label="画面"], dialog[open]'
    const TARGETS =
      'button, a[href], input, select, textarea, summary, [role="button"], [role="tab"], [role="option"], [role="menuitem"], [role="menuitemradio"]'
    const MIN_TARGET = 23.95
    const MIN_CONTRAST = 4.5

    type Rgba = { r: number; g: number; b: number; a: number }
    const canvas = document.createElement("canvas")
    canvas.width = 1
    canvas.height = 1
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (context === null) {
      throw new Error("canvas が使えない")
    }
    const parse = (color: string): Rgba => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = "#000"
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const data = context.getImageData(0, 0, 1, 1).data
      return {
        r: data[0] ?? 0,
        g: data[1] ?? 0,
        b: data[2] ?? 0,
        a: (data[3] ?? 0) / 255,
      }
    }
    const over = (front: Rgba, back: Rgba): Rgba => ({
      r: front.r * front.a + back.r * (1 - front.a),
      g: front.g * front.a + back.g * (1 - front.a),
      b: front.b * front.a + back.b * (1 - front.a),
      a: 1,
    })
    const luminance = (color: Rgba): number => {
      const channel = (value: number): number => {
        const ratio = value / 255
        return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
    }

    const roots = [...document.querySelectorAll(ROOTS)]
    const inScope = (element: Element): boolean => roots.some((root) => root.contains(element))
    const visible = (element: Element): boolean => {
      const rect = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        style.display !== "none"
      )
    }
    const describe = (element: Element): string => {
      const text = (
        element.getAttribute("aria-label") ??
        element.getAttribute("title") ??
        element.textContent ??
        ""
      )
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 24)
      return `<${element.tagName.toLowerCase()}> "${text}"`
    }
    const size = (rect: DOMRect): string =>
      `${(Math.round(rect.width * 10) / 10).toString()}x${(Math.round(rect.height * 10) / 10).toString()}`

    const smallTargets: string[] = []
    const unnamedControls: string[] = []
    for (const element of document.querySelectorAll(TARGETS)) {
      if (!inScope(element) || !visible(element)) {
        continue
      }
      if (element.closest("select") !== null && element.tagName !== "SELECT") {
        continue
      }
      const inlineInSentence =
        (element.tagName === "A" || element.getAttribute("role") === "button") &&
        getComputedStyle(element).display === "inline"
      if (inlineInSentence) {
        continue
      }
      const labels = element instanceof HTMLInputElement ? [...(element.labels ?? [])] : []
      // 名前のためだけに隠した `<label>` は 1px 角で、押す的ではない。
      const box = labels.find((label) => label.getBoundingClientRect().width > 1) ?? element
      const rect = box.getBoundingClientRect()
      if (rect.width < MIN_TARGET || rect.height < MIN_TARGET) {
        smallTargets.push(`${size(rect)} ${describe(element)}`)
      }
      const named =
        (element.textContent ?? "").trim() !== "" ||
        element.getAttribute("aria-label") !== null ||
        element.getAttribute("title") !== null ||
        labels.length > 0
      if (!named) {
        unnamedControls.push(describe(element))
      }
    }

    // 透ける面（backdrop-filter を持つ祖先）の字は、器の背景（覆いの下の絵）の上に乗る。
    // 絵を1画素も読まず、覆いの下に真っ白と真っ黒を敷いた2通りで測り、悪いほうを採る。
    // `data-panel-backdrop` が立つあいだ、静止した背景の上の面は backdrop-filter の代わりに覆いと絵の下地を敷き、面の色（`--panel-tint`）をその上に重ねる。
    const veil = parse(
      getComputedStyle(document.querySelector("[data-narrow-ground]") ?? document.body)
        .getPropertyValue("--character-veil")
        .trim() || "transparent",
    )
    const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 }
    const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 }
    const underlaid = document.documentElement.hasAttribute("data-panel-backdrop")
    const backgroundsOf = (element: Element): readonly Rgba[] | undefined => {
      const chain: Element[] = []
      for (let node: Element | null = element; node !== null; node = node.parentElement) {
        chain.push(node)
      }
      let backgrounds: Rgba[] = [WHITE]
      let seeded = false
      for (const node of chain.toReversed()) {
        const style = getComputedStyle(node)
        const tint = parse(style.getPropertyValue("--panel-tint").trim() || "transparent")
        if (!seeded && underlaid && style.backdropFilter === "none" && tint.a > 0) {
          seeded = true
          backgrounds = [over(veil, WHITE), over(veil, BLACK)].map((below) => over(tint, below))
          continue
        }
        if (!seeded && style.backdropFilter !== "none") {
          seeded = true
          backgrounds = [over(veil, WHITE), over(veil, BLACK)]
        } else if (style.backgroundImage !== "none") {
          return undefined
        }
        const color = parse(style.backgroundColor)
        if (color.a > 0) {
          backgrounds = backgrounds.map((below) => over(color, below))
        }
      }
      return backgrounds
    }
    const opacityOf = (element: Element): number => {
      let opacity = 1
      for (let node: Element | null = element; node !== null; node = node.parentElement) {
        opacity *= Number.parseFloat(getComputedStyle(node).opacity)
      }
      return opacity
    }

    const smallText = new Set<string>()
    const lowContrastText = new Set<string>()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim()
      const element = node.parentElement
      if (text === "" || element === null || !inScope(element) || !visible(element)) {
        continue
      }
      if (element.closest("script, style, canvas, svg") !== null) {
        continue
      }
      const label = `${describe(element)} "${text.slice(0, 12)}"`
      const fontSize = Number.parseFloat(getComputedStyle(element).fontSize)
      if (fontSize < MIN_FONT) {
        smallText.add(`${fontSize.toString()}px ${label}`)
      }
      if (element.closest('[aria-hidden="true"], :disabled, [aria-disabled="true"]') !== null) {
        continue
      }
      const backgrounds = backgroundsOf(element)
      if (backgrounds === undefined) {
        continue
      }
      const front = parse(getComputedStyle(element).color)
      front.a *= opacityOf(element)
      const ratio = Math.min(
        ...backgrounds.map((background) => {
          const a = luminance(over(front, background))
          const b = luminance(background)
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        }),
      )
      if (ratio < MIN_CONTRAST) {
        lowContrastText.add(`${(Math.round(ratio * 100) / 100).toString()}:1 ${label}`)
      }
    }

    return {
      smallTargets,
      unnamedControls,
      smallText: [...smallText],
      lowContrastText: [...lowContrastText],
    }
  }, MIN_FONT_SIZE)
}

export async function expectReadable(page: Page): Promise<void> {
  expect(await scanReadability(page)).toEqual({
    smallTargets: [],
    unnamedControls: [],
    smallText: [],
    lowContrastText: [],
  })
}
