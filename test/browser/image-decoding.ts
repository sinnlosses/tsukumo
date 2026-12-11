import { vi } from "vitest"

/**
 * happy-dom は画像を読み込まず canvas にも描けないので、コピーを作るブラウザの境界だけを代役にする。
 * コピーは `thumbnail` になる。戻すのは `vi.unstubAllGlobals()`（canvas の差し替えは設定の restoreMocks が戻す）。
 */
export function stubImageDecoding(thumbnail: string): void {
  vi.stubGlobal(
    "Image",
    class extends EventTarget {
      readonly naturalWidth = 1
      readonly naturalHeight = 1
      set src(_value: string) {
        queueMicrotask(() => this.dispatchEvent(new Event("load")))
      }
    },
  )
  const fake = { imageSmoothingQuality: "low", drawImage: () => {} }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- コピーを作るのに使う2つだけの代役を、構造的に合わない canvas の文脈として差し込むため
  const context = fake as unknown as CanvasRenderingContext2D
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context)
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(thumbnail)
}
