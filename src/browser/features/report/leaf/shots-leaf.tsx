// `Shots`（確認済みの場面）を Markdown に戻さず直接描く。
// 列の数は shots-leaf.css が器の幅で決め、場面を押すと画像ごとの拡大図が開く。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import {
  type ReportImageSource,
  reportImageProps,
} from "../../../../shared/report/report-image-markdown.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import type { LeafValue } from "../../../../shared/report/report-leaf-value.ts"
import type { ImageZoomItem } from "../../../components/ui/image-zoom/image-zoom.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import { ImageGalleryContext, InlineCodeText, zoomableImageSrc } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { PictureImage } from "./picture-leaf.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"
import { StatusSymbol } from "./status-symbol.tsx"

type ShotsPart = Extract<A2uiReportComponent, { readonly component: "Shots" }>
type Shot = ShotsPart["items"][number]

export function ShotsLeaf(props: {
  readonly part: A2uiReportPart<"Shots">
  readonly value: LeafValue
  readonly imageSource: ReportImageSource
}): ReactElement {
  const { part, value, imageSource } = props
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["shots"]}>
        <ImageGalleryContext value={galleryOf(part.items, imageSource)}>
          <div role="list" className={styles["shots-grid"]}>
            {part.items.map((shot, index) => (
              <ShotItem
                key={`${String(index)}:${shot.label}`}
                shot={shot}
                imageSource={imageSource}
              />
            ))}
          </div>
        </ImageGalleryContext>
      </div>
    </FoldedLeafFrame>
  )
}

/** 拡大した場面を ← → で送る並び。出せない場面は並びに入れない。 */
function galleryOf(
  shots: readonly Shot[],
  imageSource: ReportImageSource,
): readonly ImageZoomItem[] {
  return shots.flatMap((shot) => {
    const src = zoomableImageSrc(reportImageProps(imageSource, shot.path).src)
    return src === undefined ? [] : [{ src, alt: plainInline(shot.label) }]
  })
}

function ShotItem(props: {
  readonly shot: Shot
  readonly imageSource: ReportImageSource
}): ReactElement {
  const { shot } = props
  return (
    <div role="listitem" className={styles["shots-item"]}>
      <div className={styles["shots-thumb"]}>
        <PictureImage imageSource={props.imageSource} path={shot.path} alt={shot.label} />
      </div>
      <div className={styles["shots-label"]}>
        <StatusSymbol status={shot.status} />
        <Text element="span" size="label" tone="inherit" weight="inherit" className="">
          <InlineCodeText text={shot.label} />
        </Text>
      </div>
      <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
        {`${String(shot.width)} 幅`}
      </Text>
    </div>
  )
}
