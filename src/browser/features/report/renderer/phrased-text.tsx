// 素の字を、文節の境目で折れ、数と単位の間で折れないように描く。

import { Fragment, type ReactElement } from "react"

import { phrasePiecesOf } from "../../../domain/report/phrase.ts"
import styles from "./report-notation.module.css"

export function PhrasedText(props: { readonly text: string }): ReactElement {
  return (
    <>
      {phrasePiecesOf(props.text).map((piece, index) => {
        const key = `${String(index)}:${piece.kind}`
        switch (piece.kind) {
          case "break":
            return <wbr key={key} />
          case "keep":
            return (
              <span key={key} className={styles["report-keep"]}>
                {piece.value}
              </span>
            )
          case "text":
            return <Fragment key={key}>{piece.value}</Fragment>
        }
      })}
    </>
  )
}
