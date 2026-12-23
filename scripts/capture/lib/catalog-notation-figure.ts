// レポートの記法のうち、図と画像の注の場面。

import { MAIN_REGION_SELECTOR } from "./capture-page.ts"
import { CAPTIONED_SELECTOR, IMAGE_NOTES_SELECTOR } from "./catalog-selector.ts"
import type { CatalogEntry } from "./catalog-type.ts"

export const NOTATION_FIGURE_ENTRIES: readonly CatalogEntry[] = [
  {
    name: "report-tall-figure",
    scene: "report-tall-figure",
    label: "縦に長い図（mermaid・svg・画像）が読む面の 70% までに収まる",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "report-image" },
    prepare: [],
    skipReveal: true,
    settle: { kind: "selector", selector: CAPTIONED_SELECTOR, phase: "before-prepare" },
  },
  {
    name: "report-interim-nested",
    scene: "report-interim-nested",
    label: "中間レポートの箱の中の塊に枠が無く、箱が1段になる",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [
      { kind: "wait", selector: `${MAIN_REGION_SELECTOR} summary` },
      { kind: "click", selector: `${MAIN_REGION_SELECTOR} summary` },
    ],
    skipReveal: true,
    settle: {
      kind: "selector",
      selector: `${MAIN_REGION_SELECTOR} [class*="report-stat_"]`,
      phase: "after-prepare",
    },
  },
  {
    name: "report-figure-none",
    scene: "report-figure-none",
    label: "レポートの図の欄が none（何も描かず、節の図が図 1）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [],
    skipReveal: true,
    settle: { kind: "selector", selector: CAPTIONED_SELECTOR, phase: "before-prepare" },
  },
  {
    name: "report-image-notes",
    scene: "report-image",
    label: "画像に番号つきの説明を添えた塊（画像が読めて、説明が番号つきで並ぶ）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "report-image" },
    prepare: [{ kind: "scroll", selector: IMAGE_NOTES_SELECTOR }],
    skipReveal: true,
    settle: { kind: "selector", selector: IMAGE_NOTES_SELECTOR, phase: "before-prepare" },
  },
]
