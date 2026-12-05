// 番号つきの題の包み（図・表）と、中の題の行・グラフの読み上げの名前を、見えている題の行に結ぶ。
// 包みが題の行の id を1つ振り、外の題から内の題への id の並びを中へ配る。
// Chromium は figcaption からも図の名前を取らないので、名前は aria-labelledby で題の行を指して付ける。

import {
  createContext,
  use,
  useId,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react"

export type FigureCaption =
  | { readonly kind: "none" }
  | { readonly kind: "captioned"; readonly captionIds: readonly string[] }

type CaptionedScope = {
  readonly captionId: string
  readonly caption: FigureCaption
}

const FigureCaptionContext = createContext<FigureCaption>({ kind: "none" })

/** 番号つきの題の包み。題の行を名前にする `role="figure"` の div で、中へ題の id を配る。 */
export function CaptionedFigure(props: ComponentProps<"div">): ReactElement {
  const { captionId, caption } = useCaptionedScope()
  return (
    <div {...props} role="figure" aria-labelledby={captionId}>
      <FigureCaptionScope caption={caption}>{props.children}</FigureCaptionScope>
    </div>
  )
}

export function FigureCaptionScope(props: {
  readonly caption: FigureCaption
  readonly children: ReactNode
}): ReactElement {
  return <FigureCaptionContext value={props.caption}>{props.children}</FigureCaptionContext>
}

/** 新しい題の id を1つ振り、外から配られた題の id の並びの後ろへ足す。 */
export function useCaptionedScope(): CaptionedScope {
  const outer = use(FigureCaptionContext)
  const captionId = useId()
  const outerIds = outer.kind === "captioned" ? outer.captionIds : []
  return { captionId, caption: { kind: "captioned", captionIds: [...outerIds, captionId] } }
}

export function useFigureCaption(): FigureCaption {
  return use(FigureCaptionContext)
}

/** 題の行に付ける属性。いちばん内の包みの題の id を振り、包みの外では何も付けない。 */
export function useCaptionRow(): { readonly id?: string } {
  const caption = use(FigureCaptionContext)
  return caption.kind === "captioned" ? { id: caption.captionIds.at(-1) } : {}
}
