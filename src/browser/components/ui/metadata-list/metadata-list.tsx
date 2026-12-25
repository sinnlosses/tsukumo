// 名前と値の組の並びを描く部品。中身は Astryx の `MetadataList` と `MetadataListItem`。

import {
  MetadataList as AstryxMetadataList,
  MetadataListItem as AstryxMetadataListItem,
} from "@astryxdesign/core/MetadataList"
import type { ReactElement, ReactNode } from "react"

import styles from "./metadata-list.module.css"

export type MetadataListProps = {
  readonly title?: ReactNode
  readonly children: ReactNode
}

export function MetadataList(props: MetadataListProps): ReactElement {
  return (
    <AstryxMetadataList title={props.title} columns="single">
      {props.children}
    </AstryxMetadataList>
  )
}

export type MetadataListItemProps = {
  /** 名前。インラインコードなどを含むときは要素で渡す。 */
  readonly label: string | ReactElement
  readonly children: ReactNode
}

export function MetadataListItem(props: MetadataListItemProps): ReactElement {
  if (typeof props.label === "string") {
    return <AstryxMetadataListItem label={props.label}>{props.children}</AstryxMetadataListItem>
  }
  // Astryx の `label` は文字列だけなので、要素は名前の前に置ける `icon` に渡して名前を空にする。
  // `span` で包むのは、`icon` の枠が flex なので、字とコードが別々の flex の子にならないようにするため。
  return (
    <AstryxMetadataListItem
      className={styles["element-label"]}
      label=""
      icon={<span>{props.label}</span>}
    >
      {props.children}
    </AstryxMetadataListItem>
  )
}
