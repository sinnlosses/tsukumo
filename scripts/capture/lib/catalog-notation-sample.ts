// レポートの記法の見本（引用・表・注意・図・グラフ）の場面。

import {
  CHART_SELECTOR,
  MERMAID_SELECTOR,
  NOTE_FAVOR_SELECTOR,
  NOTE_KINDS_SELECTOR,
  NOTE_MEMO_SELECTOR,
} from "./catalog-selector.ts"
import { SCENE_END_SETTLE, type CatalogEntry } from "./catalog-type.ts"

export const NOTATION_SAMPLE_ENTRIES: readonly CatalogEntry[] = [
  {
    name: "notation",
    scene: "notation",
    label: "レポートの記法（引用・表・注意）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [],
    skipReveal: true,
    settle: SCENE_END_SETTLE,
  },
  // 記法の見本は領域に1枚ぶんが入らない（1400x900 で 1358px のうち 855px が領域の外）。
  // 領域を伸ばして1枚にすると他の領域が重なって本番と別の姿になるので、送って複数枚に分ける。
  {
    name: "notation-note",
    scene: "notation",
    label: "レポートの記法（note の種別。領域を送った先）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: NOTE_KINDS_SELECTOR }],
    skipReveal: false,
    settle: SCENE_END_SETTLE,
  },
  {
    name: "notation-memo",
    scene: "notation",
    label: "レポートの記法（メモ。領域を送った先）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: NOTE_MEMO_SELECTOR }],
    skipReveal: true,
    settle: SCENE_END_SETTLE,
  },
  {
    name: "notation-favor",
    scene: "notation",
    label: "レポートの記法（お願い。領域を送った先）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: NOTE_FAVOR_SELECTOR }],
    // お願いはレポートの末尾なので、図と同じく演出が終わるまで送り位置を戻され続ける。
    skipReveal: true,
    settle: SCENE_END_SETTLE,
  },
  {
    name: "notation-figure",
    scene: "notation",
    label: "レポートの記法（図。領域を送った先）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: MERMAID_SELECTOR }],
    // 図はレポートの末尾に近く、演出が終わるまで見えていない（`CatalogEntry` の `skipReveal` の説明）。
    skipReveal: true,
    settle: SCENE_END_SETTLE,
  },
  {
    name: "notation-chart",
    scene: "notation",
    label: "レポートの記法（グラフ。領域を送った先）",
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    prepare: [{ kind: "scroll", selector: CHART_SELECTOR }],
    skipReveal: true,
    settle: SCENE_END_SETTLE,
  },
]
