// レポートの記法のうち、ほかの族の後ろに撮る場面（印つきの graph・画像が出せない札・流れ）。

import { FLOW_SELECTOR, GRAPH_LEGEND_SELECTOR, IMAGE_NOTES_SELECTOR } from "./catalog-selector.ts"
import { SCENE_END_SETTLE, type CatalogEntry } from "./catalog-type.ts"

export const NOTATION_OTHER_ENTRIES: readonly CatalogEntry[] = [
  {
    name: "report-graph-change",
    scene: "report-before-after",
    label: "印つきの graph（足した・消した・変えたの色と凡例）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "report-image" },
    prepare: [{ kind: "scroll", selector: GRAPH_LEGEND_SELECTOR }],
    skipReveal: true,
    settle: { kind: "selector", selector: GRAPH_LEGEND_SELECTOR, phase: "before-prepare" },
  },
  {
    name: "report-image-missing",
    scene: "report-image",
    label: "画像に番号つきの説明を添えた塊（画像を置いていないので「出せない」の札が出る）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: IMAGE_NOTES_SELECTOR }],
    skipReveal: true,
    settle: { kind: "selector", selector: IMAGE_NOTES_SELECTOR, phase: "before-prepare" },
  },
  {
    name: "notation-flow",
    scene: "notation",
    label: "レポートの記法（流れ。領域を送った先）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: FLOW_SELECTOR }],
    skipReveal: true,
    settle: SCENE_END_SETTLE,
  },
]
