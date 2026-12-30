// 流れの行を、読んでいる場所を引く印の付いた要素で包む。

import type { ReactElement, ReactNode } from "react"

import { READING_ROW_ATTRIBUTE, rowMarkOf } from "./domain/reading-mark.ts"
import type { ProgressItem, StreamItem } from "./domain/stream-item-list.ts"

/** 印の無い行は包まずに描く。本文を包むと、流れの組の中の間隔を決める `stream.css` の規則から外れる。 */
export function ReadingRow(props: {
  readonly turnId: number
  readonly item: StreamItem | ProgressItem
  readonly children: ReactNode
}): ReactElement {
  const mark = rowMarkOf(props.turnId, props.item)
  if (mark === undefined) {
    return <>{props.children}</>
  }
  return <div {...{ [READING_ROW_ATTRIBUTE]: mark }}>{props.children}</div>
}
