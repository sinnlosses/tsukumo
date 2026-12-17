import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import {
  PromptAttachmentChips,
  PromptDocumentCards,
  PromptImageThumbnails,
} from "../../../../../../../src/browser/components/page/conversation/components/prompt-image/prompt-image.tsx"
import type { PromptDocument } from "../../../../../../../src/shared/session-driver/prompt-document.ts"
import {
  type PromptImage,
  promptImagePath,
  type RecordedPromptImage,
} from "../../../../../../../src/shared/session-driver/prompt-image.ts"
import { setPageUrl } from "../../../../../../dom-setup.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../../query-client.tsx"

const IMAGE_A: PromptImage = {
  full: "data:image/png;base64,fullA",
  thumbnail: "data:image/png;base64,thumbA",
}
const IMAGE_B: PromptImage = {
  full: "data:image/png;base64,fullB",
  thumbnail: "data:image/png;base64,thumbB",
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/**
 * ブラウザの画像の読み込みの代役。jsdom は画像を読み込まないので、読み込みを `error` で終わらせる
 * （格納先から原寸が消えていた）。
 */
class UnreadableImage extends EventTarget {
  readonly naturalWidth = 0
  readonly naturalHeight = 0
  set src(_value: string) {
    queueMicrotask(() => this.dispatchEvent(new Event("error")))
  }
}

const DOCUMENT_A: PromptDocument = { format: "text", name: "架空のメモ.md", text: "架空の本文" }

function renderChips(
  images: readonly PromptImage[],
  onRemove: (index: number) => void = () => {},
  documents: readonly PromptDocument[] = [],
  onRemoveDocument: (index: number) => void = () => {},
): void {
  render(
    <PromptAttachmentChips
      images={images}
      documents={documents}
      onRemoveImage={onRemove}
      onRemoveDocument={onRemoveDocument}
    />,
  )
}

/** `ThemeRoot` の外で描くので、閉じるボタンの名前は Astryx の英語の文言のまま。 */
const CLOSE_NAME = "Close"

/** 拡大の面（開いているときだけ木に居る）。 */
function zoomDialog(): Element | null {
  return document.querySelector("dialog[aria-label='画像の拡大']")
}

it.each([
  ["PromptAttachmentChips", () => renderChips([])],
  ["PromptDocumentCards", () => render(<PromptDocumentCards documents={[]} />)],
  ["PromptImageThumbnails", () => render(<PromptImageThumbnails images={[]} />)],
])("%s は1枚も無ければ何も描かない", (_name, renderEmpty) => {
  renderEmpty()

  expect(document.querySelector(".prompt-images")).toBeNull()
})

describe("PromptAttachmentChips", () => {
  it("札の末尾に、画像と文書を合わせた件数と上限を出し、画像 → 文書の順に並べる", () => {
    renderChips([IMAGE_A], () => {}, [DOCUMENT_A])

    expect(screen.getByText("2 / 2 件")).toBeDefined()
    const items = [...document.querySelectorAll("li")]
    expect(items[0]?.querySelector("img")).not.toBeNull()
    expect(items[1]?.textContent).toContain("架空のメモ.md")
  })

  it("文書の `×` を押すと、その文書を外す通知が飛ぶ", () => {
    const removed: number[] = []
    renderChips(
      [],
      () => {},
      [DOCUMENT_A],
      (index) => removed.push(index),
    )

    fireEvent.click(screen.getByRole("button", { name: "架空のメモ.md を外す" }))

    expect(removed).toEqual([0])
  })

  it("文書の札はファイル名の全体を title に持ち、名前が省略されても全体を見られる", () => {
    renderChips([], () => {}, [DOCUMENT_A])

    const card = document.querySelector('[class*="prompt-document-card"]')
    expect(card?.getAttribute("title")).toBe("架空のメモ.md")
  })

  it("ファイル名の方向の制御文字は印に替え、拡張子を論理の順のまま見せる", () => {
    const name = "invoice‮txt.exe"
    renderChips([], () => {}, [{ format: "text", name, text: "架空の本文" }])

    const card = document.querySelector('[class*="prompt-document-card"]')
    expect(card?.getAttribute("title")).toBe("invoice⟦U+202E⟧txt.exe")
    expect(screen.getByText("invoice⟦U+202E⟧txt.exe")).toBeDefined()
    expect(screen.getByRole("button", { name: "invoice⟦U+202E⟧txt.exe を外す" })).toBeDefined()
  })

  it("送ったあとの文書の札は押せる要素を持たない", () => {
    render(
      <PromptDocumentCards
        documents={[{ format: "pdf", name: "架空の仕様書.pdf", bytes: 1_258_291 }]}
      />,
    )

    expect(screen.getByText("PDF・1.2 MB")).toBeDefined()
    expect(screen.queryAllByRole("button")).toEqual([])
  })

  it("絵を押すと、その原寸で拡大の面が開く", () => {
    renderChips([IMAGE_A, IMAGE_B])

    fireEvent.click(
      typedElement(
        screen.getAllByRole("button", { name: "この画像を拡大" })[1],
        HTMLElement,
        "2件目の画像を拡大するボタン",
      ),
    )

    const dialog = zoomDialog()
    expect(dialog?.hasAttribute("open")).toBe(true)
    expect(dialog?.querySelector("img")?.getAttribute("src")).toBe(IMAGE_B.full)
  })

  it("`×` を押しても拡大の面は開かず、外す通知だけが飛ぶ", () => {
    const removed: number[] = []
    renderChips([IMAGE_A], (index) => removed.push(index))

    fireEvent.click(screen.getByRole("button", { name: "この画像を外す" }))

    expect(removed).toEqual([0])
    expect(zoomDialog()).toBeNull()
  })

  it("閉じるボタンで拡大の面が閉じる", () => {
    renderChips([IMAGE_A])

    fireEvent.click(screen.getByRole("button", { name: "この画像を拡大" }))
    expect(zoomDialog()).not.toBeNull()

    fireEvent.click(screen.getByRole("button", { name: CLOSE_NAME }))
    expect(zoomDialog()).toBeNull()
  })
})

describe("PromptImageThumbnails", () => {
  // 記録に載っているコピーと id の組（id は架空の UUID）。
  const RECORDED_A = {
    kind: "sent",
    id: "0b6f7a52-3c1e-4d7a-9f2b-5e8c1d4a6b3f",
    thumbnail: "data:image/png;base64,thumbA",
  } as const satisfies RecordedPromptImage
  const RECORDED_B = {
    kind: "sent",
    id: "7d1c2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
    thumbnail: "data:image/png;base64,thumbB",
  } as const satisfies RecordedPromptImage

  function zoomedImage(): HTMLImageElement | null {
    return zoomDialog()?.querySelector("img") ?? null
  }

  /** 拡大の面が原寸を読めるか確かめる `Image` の読み込みが失敗した（格納先から消えていて 404 だった）ことにする。 */
  async function failZoomedImage(): Promise<void> {
    await waitFor(() => expect(zoomedImage()?.getAttribute("src")).toBe(RECORDED_A.thumbnail))
  }

  it("コピーを押すと、格納先の原寸を起動トークン付きの経路で拡大の面に開く", () => {
    setPageUrl("http://127.0.0.1:7517/?t=fictional-token")
    render(<PromptImageThumbnails images={[RECORDED_A, RECORDED_B]} />)

    expect(zoomDialog()).toBeNull()
    fireEvent.click(
      typedElement(
        screen.getAllByRole("button", { name: "この画像を拡大" })[1],
        HTMLElement,
        "2件目の画像を拡大するボタン",
      ),
    )

    expect(zoomDialog()?.hasAttribute("open")).toBe(true)
    expect(zoomedImage()?.getAttribute("src")).toBe(
      `${promptImagePath(RECORDED_B.id)}?t=fictional-token`,
    )
  })

  it("原寸を読めなかった（格納先から消えていた）ときは、コピーを出して手放したことを1行添える", async () => {
    vi.stubGlobal("Image", UnreadableImage)
    render(<PromptImageThumbnails images={[RECORDED_A]} />)

    fireEvent.click(screen.getByRole("button", { name: "この画像を拡大" }))
    await failZoomedImage()

    expect(zoomDialog()?.hasAttribute("open")).toBe(true)
    expect(zoomedImage()?.getAttribute("src")).toBe(RECORDED_A.thumbnail)
    expect(zoomDialog()?.textContent).toContain("原寸はもう手放した")
  })

  it("閉じてから開き直すと、また原寸を取りに行く", async () => {
    vi.stubGlobal("Image", UnreadableImage)
    render(<PromptImageThumbnails images={[RECORDED_A]} />)

    fireEvent.click(screen.getByRole("button", { name: "この画像を拡大" }))
    await failZoomedImage()
    fireEvent.click(screen.getByRole("button", { name: CLOSE_NAME }))
    expect(zoomDialog()).toBeNull()

    fireEvent.click(screen.getByRole("button", { name: "この画像を拡大" }))

    expect(zoomedImage()?.getAttribute("src")?.startsWith(promptImagePath(RECORDED_A.id))).toBe(
      true,
    )
    expect(zoomDialog()?.textContent).not.toContain("原寸はもう手放した")
  })
})

describe("PromptImageThumbnails（続きから復元した依頼）", () => {
  const RESTORED = {
    kind: "restored",
    id: "3e2d1c0b-9a8f-4e7d-8c6b-5a4f3e2d1c0b",
  } as const satisfies RecordedPromptImage
  it("棚に原寸が無ければコピーを描かない", async () => {
    vi.stubGlobal("Image", UnreadableImage)
    const client = createTestQueryClient()
    render(<PromptImageThumbnails images={[RESTORED]} />, {
      wrapper: queryClientWrapper(client),
    })

    await vi.waitFor(() => {
      expect(client.getQueryCache().getAll()[0]?.state.status).toBe("success")
    })
    expect(screen.queryByRole("button", { name: "この画像を拡大" })).toBeNull()
  })
})
