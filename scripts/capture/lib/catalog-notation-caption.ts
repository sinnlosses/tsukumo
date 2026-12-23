// レポートの記法のうち、図と表の題と図の欄の場面。

import {
  CAPTIONED_FIGURE_SELECTOR,
  CAPTIONED_MERMAID_SELECTOR,
  CAPTIONED_SELECTOR,
} from "./catalog-selector.ts"
import type { CatalogEntry } from "./catalog-type.ts"

export const NOTATION_CAPTION_ENTRIES: readonly CatalogEntry[] = [
  {
    name: "report-caption-table",
    scene: "report-caption",
    label: "図と表の題（表の題は本体の上。長い題は本体の幅で折り返す）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: CAPTIONED_SELECTOR }],
    skipReveal: true,
    settle: { kind: "selector", selector: CAPTIONED_SELECTOR, phase: "before-prepare" },
  },
  {
    name: "report-caption-figure",
    scene: "report-caption",
    label: "図と表の題（図の題は本体の下。mermaid・グラフ）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: CAPTIONED_MERMAID_SELECTOR }],
    skipReveal: true,
    settle: { kind: "selector", selector: CAPTIONED_FIGURE_SELECTOR, phase: "after-prepare" },
  },
  {
    name: "report-figure",
    scene: "report-figure",
    label: "レポートの図の欄（検証結果の下に図 1、節の図は図 2）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [],
    skipReveal: true,
    settle: { kind: "selector", selector: CAPTIONED_SELECTOR, phase: "before-prepare" },
  },
]
