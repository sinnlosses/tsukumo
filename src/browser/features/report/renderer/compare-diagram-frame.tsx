// `Compare` の図の側を並べる枠。側の mermaid の図は側の幅に収めて段を当てないので、側どうしの縮尺をそろえるのと、縦に積む判定はここが受け持つ。
// 帯の `graph` の図も同じ判定に入る。縮んだ図の拡大の印は、mermaid の図はここ、帯の図は `ZoomableSvgFigure` が付ける。

import { type ReactElement, type ReactNode, useRef } from "react"

import { useMountEffect } from "../../../hooks/use-mount-effect.ts"
import { figureLegendMark } from "./figure-legend.ts"
import { fitCompareDiagrams } from "./mermaid-fit.ts"

type CompareDiagramFrameProps = {
  readonly className: string
  readonly children: ReactNode
}

export function CompareDiagramFrame(props: CompareDiagramFrameProps): ReactElement {
  const frameRef = useRef<HTMLDivElement>(null)

  useMountEffect(() => {
    const frame = frameRef.current
    return frame === null ? undefined : watchCompareDiagrams(frame)
  })

  return (
    <div ref={frameRef} className={props.className} {...figureLegendMark.frame}>
      {props.children}
    </div>
  )
}

/** 図の差し込み（非同期）と、枠の大きさ・見せる側の切り替えのたびに測り直す。戻り値は止める関数。 */
function watchCompareDiagrams(frame: HTMLElement): () => void {
  const update = (): void => fitCompareDiagrams(frame)
  update()
  const resize = new ResizeObserver(update)
  resize.observe(frame)
  const insertion = new MutationObserver(update)
  insertion.observe(frame, { childList: true, subtree: true })
  return () => {
    resize.disconnect()
    insertion.disconnect()
  }
}
