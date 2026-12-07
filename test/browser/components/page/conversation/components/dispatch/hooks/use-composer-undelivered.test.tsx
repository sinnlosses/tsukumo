import { ORPCError } from "@orpc/client"
import { act, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { useComposer } from "../../../../../../../../src/browser/components/page/conversation/components/dispatch/hooks/use-composer.ts"
import { useArchitectureMapSelection } from "../../../../../../../../src/browser/features/architecture-map/architecture-map-selection.ts"
import { FRAME_ERROR_REASON } from "../../../../../../../../src/shared/frame-error-reason.ts"
import {
  BOX,
  key,
  press,
  registerComposerCleanup,
  renderUseComposer,
  type,
} from "./use-composer-fixture.ts"

/**
 * `<Composer>` を描かずに、届かなかった依頼の文面・添付画像・箱のバッジを入力欄へ戻す振る舞いだけを測る。
 * フィクスチャはすべて手で書いた架空のもの
 */

registerComposerCleanup()

describe("useComposer の届かなかった依頼", () => {
  const THUMBNAIL = "data:image/webp;base64,AAAA"

  afterEach(() => {
    useArchitectureMapSelection.setState({ badge: undefined })
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** happy-dom は画像を読み込まず canvas にも描けないので、コピーを作るブラウザの境界だけを代役にする。 */
  function stubImageDecoding(): void {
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
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(THUMBNAIL)
  }

  async function attachImage(result: {
    readonly current: ReturnType<typeof useComposer>
  }): Promise<void> {
    stubImageDecoding()
    const input = document.createElement("input")
    Object.defineProperty(input, "files", {
      value: [new File(["架空の画像"], "fictional.png", { type: "image/png" })],
    })
    act(() => {
      result.current.promptImage.onImagesChosen({ target: input })
    })
    await waitFor(() => {
      expect(result.current.promptImage.images).toHaveLength(1)
    })
  }

  it.each([
    [
      "断られた",
      () =>
        Promise.reject(
          new ORPCError("REFUSED", { data: { reason: FRAME_ERROR_REASON.sessionOccupied } }),
        ),
    ],
    ["接続が切れた", () => Promise.reject(new Error("架空の切断"))],
  ])("%s依頼は、文面・添付画像・箱のバッジを入力欄に戻す", async (_, fail) => {
    const { result } = renderUseComposer({}, (command) =>
      command.procedure === "session.prompt" ? fail() : undefined,
    )
    act(() => {
      useArchitectureMapSelection.getState().attachBadge(BOX)
    })
    await attachImage(result)
    type(result, "架空の依頼")

    press(result, key("Enter", { meta: true }))

    await waitFor(() => {
      expect(result.current.input.draft.text).toBe("架空の依頼")
    })
    expect(result.current.promptImage.images).toEqual([
      { full: expect.stringMatching(/^data:image\/png;base64,/), thumbnail: THUMBNAIL },
    ])
    expect(result.current.mapBox.badge?.id).toBe("架空の箱")
  })

  it("戻すまでに打った字は上書きせず、改行1つを挟んで末尾に足す", async () => {
    const refusal = Promise.withResolvers<never>()
    const { result } = renderUseComposer({}, (command) =>
      command.procedure === "session.prompt" ? refusal.promise : undefined,
    )
    type(result, "架空の依頼")
    press(result, key("Enter", { meta: true }))
    type(result, "あとから打った字")

    refusal.reject(new Error("架空の切断"))

    await waitFor(() => {
      expect(result.current.input.draft).toEqual({
        text: "あとから打った字\n架空の依頼",
        caret: "あとから打った字\n架空の依頼".length,
      })
    })
  })
})
