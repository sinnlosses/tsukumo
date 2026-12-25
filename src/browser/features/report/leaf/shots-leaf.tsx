// `Shots`（確認済みの場面）を Markdown に戻さず直接描く。
// 列の数は shots-leaf.css が器の幅で決め、場面を押すと画像ごとの拡大図が開く。

import type { ReactElement } from "react"

import type { A2uiReportComponent } from "../../../../shared/report/a2ui-report-catalog.ts"
import type { A2uiReportPart } from "../../../../shared/report/a2ui-report-outline.ts"
import { plainInline } from "../../../../shared/report/report-inline-markdown.ts"
import type { ImageZoomGallery } from "../../../components/ui/image-zoom/image-zoom.tsx"
import { StatusIcon } from "../../../components/ui/status-icon/status-icon.tsx"
import { Text } from "../../../components/ui/text/text.tsx"
import {
  type ReportImageSource,
  reportImageProps,
} from "../../../domain/report/report-image-source.ts"
import type { LeafValue } from "../../../domain/report/report-leaf-value.ts"
import { CELL_STATUS_MARKS } from "../domain/table-layout.ts"
import { ImageGalleryContext, InlineCodeText, zoomableImageSrc } from "../markdown.tsx"
import styles from "./leaf.module.css"
import { PictureImage } from "./picture-leaf.tsx"
import { FoldedLeafFrame } from "./report-leaf-frame.tsx"

type ShotsPart = Extract<A2uiReportComponent, { readonly component: "Shots" }>
type Shot = ShotsPart["items"][number]

export function ShotsLeaf(props: {
  readonly part: A2uiReportPart<"Shots">
  readonly value: LeafValue
  readonly imageSource: ReportImageSource
}): ReactElement {
  const { part, value, imageSource } = props
  const galleries = galleriesOf(part.items, imageSource)
  return (
    <FoldedLeafFrame value={value} title={part.title} fit={false} fold={part.fold} swap={false}>
      <div className={styles["shots"]}>
        <div role="list" className={styles["shots-grid"]}>
          {part.items.map((shot, index) => (
            <ShotItem
              key={`${String(index)}:${shot.label}`}
              shot={shot}
              imageSource={imageSource}
              gallery={galleries.get(index)}
            />
          ))}
        </div>
      </div>
    </FoldedLeafFrame>
  )
}

/**
 * 場面の番号ごとの、拡大した場面を ← → で送る並びと、その場面の並びの中の番号。
 * 出せない場面は並びに入れず、番号も持たない。
 */
function galleriesOf(
  shots: readonly Shot[],
  imageSource: ReportImageSource,
): ReadonlyMap<number, ImageZoomGallery> {
  const zoomable = shots.flatMap((shot, index) => {
    const src = zoomableImageSrc(reportImageProps(imageSource, shot.path).src)
    return src === undefined ? [] : [{ index, item: { src, alt: plainInline(shot.label) } }]
  })
  const items = zoomable.map(({ item }) => item)
  return new Map(zoomable.map(({ index }, start) => [index, { items, start }]))
}

function ShotItem(props: {
  readonly shot: Shot
  readonly imageSource: ReportImageSource
  readonly gallery?: ImageZoomGallery
}): ReactElement {
  const { shot } = props
  const picture = <PictureImage imageSource={props.imageSource} path={shot.path} alt={shot.label} />
  return (
    <div role="listitem" className={styles["shots-item"]}>
      {/* 切り出しで中身が欠けうるので、拡大できる場面には縮み具合に関わらず「拡大」の印を出す。 */}
      <div
        className={styles["shots-thumb"]}
        data-zoom-badge={props.gallery === undefined ? undefined : ""}
      >
        {props.gallery === undefined ? (
          picture
        ) : (
          <ImageGalleryContext value={props.gallery}>{picture}</ImageGalleryContext>
        )}
      </div>
      <div className={styles["shots-label"]}>
        <span className={styles["status-icon-slot"]}>
          <StatusIcon status={shot.status} label={CELL_STATUS_MARKS[shot.status].label} />
        </span>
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
