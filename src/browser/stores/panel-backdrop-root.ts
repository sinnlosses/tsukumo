// 静止した背景の上の透ける面に敷く、事前にぼかした背景の絵を作り、`<html data-panel-backdrop>` と `--panel-backdrop-image` へ差す。
// この2つを書くのはここだけ。何をするかの判断と画素の計算は `panel-backdrop`、面の描き方は `panel.css` の `--panel-underlay`。
// 入力（背景の素材・パネルのぼかし・窓の大きさ）の最後の値を持ち、どれかが変わると印を下ろして作り直す。
// 印が下りているあいだ、面は今の `backdrop-filter` で描かれる。

import {
  bakeGeometry,
  blurAndSaturate,
  type PanelBackdropInput,
  type PanelBackdropPlan,
  planPanelBackdrop,
} from "../domain/panel-backdrop.ts"

const IMAGE_TOKEN_NAME = "--panel-backdrop-image"

/** 入力が止まってから作り始めるまで（ミリ秒）。歯車や窓をドラッグしているあいだは作らない。 */
const SETTLE_MS = 250

type RootState =
  | { readonly kind: "live" }
  | { readonly kind: "plain" }
  | { readonly kind: "baked"; readonly image: string }

let input: PanelBackdropInput = { blurPx: 0, viewport: { width: 0, height: 0 } }
let generation = 0

/** 背景の素材の URL。`--character-background-image` を差す・外すのと同じ同期の区間で呼ぶ。 */
export function setPanelBackdropImage(image?: string): void {
  if (image !== input.image) {
    update({ ...input, image })
  }
}

/** パネルのぼかし（CSS px）。`--panel-blur-user` を差すのと同じ同期の区間で呼ぶ。 */
export function setPanelBackdropBlur(blurPx: number): void {
  if (blurPx !== input.blurPx) {
    update({ ...input, blurPx })
  }
}

/** 窓の大きさの変わりを見張る。起動時に1回呼ぶ。 */
export function followViewportForPanelBackdrop(): void {
  readViewport()
  window.addEventListener("resize", readViewport)
}

function readViewport(): void {
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  if (viewport.width !== input.viewport.width || viewport.height !== input.viewport.height) {
    update({ ...input, viewport })
  }
}

/** 作り直しは世代の数で見分け、待つあいだに次の入力が来た回は作らず、作り終えた時点で古い回は書かない。 */
function update(next: PanelBackdropInput): void {
  input = next
  generation += 1
  const plan = planPanelBackdrop(next)
  writeRoot(plan.kind === "plain" ? { kind: "plain" } : { kind: "live" })
  if (plan.kind !== "bake") {
    return
  }
  const bakeGeneration = generation
  setTimeout(() => {
    if (bakeGeneration !== generation) {
      return
    }
    bakeImage(plan).then(
      (image) => {
        if (bakeGeneration === generation) {
          writeRoot({ kind: "baked", image })
        }
      },
      () => {
        // 読めない・壊れた素材は live のまま（面は今の backdrop-filter で描く）。
      },
    )
  }, SETTLE_MS)
}

function writeRoot(state: RootState): void {
  const root = document.documentElement
  if (state.kind === "baked") {
    root.style.setProperty(IMAGE_TOKEN_NAME, `url("${state.image}")`)
  } else {
    root.style.removeProperty(IMAGE_TOKEN_NAME)
  }
  if (state.kind === "live") {
    delete root.dataset["panelBackdrop"]
  } else {
    root.dataset["panelBackdrop"] = state.kind
  }
}

/** 素材を窓の範囲で縮めて描き、ぼかして data URL にする。canvas は作り終えたら放す。 */
async function bakeImage(plan: Extract<PanelBackdropPlan, { kind: "bake" }>): Promise<string> {
  const source = new Image()
  source.src = plan.image
  await source.decode()
  const { crop, output, sigma } = bakeGeometry(
    { width: source.naturalWidth, height: source.naturalHeight },
    plan.viewport,
    plan.blurPx,
  )
  const canvas = document.createElement("canvas")
  canvas.width = output.width
  canvas.height = output.height
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (context === null) {
      throw new Error("canvas の 2d の文脈が取れない")
    }
    context.imageSmoothingQuality = "high"
    context.drawImage(
      source,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      output.width,
      output.height,
    )
    const blurred = blurAndSaturate(context.getImageData(0, 0, output.width, output.height), sigma)
    const data = new Uint8ClampedArray(blurred.data)
    context.putImageData(new ImageData(data, output.width, output.height), 0, 0)
    return canvas.toDataURL(isOpaque(data) ? "image/jpeg" : "image/png")
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

/** JPEG はアルファを持てないので、透ける画素のある絵は PNG にする。 */
function isOpaque(data: Uint8ClampedArray): boolean {
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] !== 255) {
      return false
    }
  }
  return true
}
