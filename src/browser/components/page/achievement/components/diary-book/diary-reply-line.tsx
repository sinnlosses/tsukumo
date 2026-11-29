// 見開きの右ページの本文の後ろに置く、利用者のひとことの1列（読むだけ）。
// 書き手の本文の段落と見分けが付くよう、見出し語と罫を付け、字を一回り小さく控えめな色にする。
import type { ReactElement } from "react"

import type { DiaryReplyNote } from "../../domain/diary-reply.ts"
import styles from "./diary-book.module.css"

export function DiaryReplyLine(props: { readonly reply: DiaryReplyNote }): ReactElement {
  return (
    <figure aria-label="あなたのひとこと" className={styles["diary-book-reply"]}>
      <figcaption className={styles["diary-book-reply-head"]}>
        あなたのひとこと
        {props.reply.timeLabel !== undefined && <span>{props.reply.timeLabel}</span>}
      </figcaption>
      <p className={styles["diary-book-reply-body"]}>{props.reply.body}</p>
    </figure>
  )
}
