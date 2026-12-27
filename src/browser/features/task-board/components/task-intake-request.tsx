// 受付から来たドラフトの依頼の文。分類のカードの本文の頭と、1件の詳細の本文の先頭に置く。

import type { ReactElement } from "react"

import { useIntakeRequest } from "../hooks/use-intake-request.ts"
import styles from "./task-intake-request.module.css"

/** 本文の頭の段落。依頼の文を「」で先頭に置き、要約を続ける。 */
export function TaskIntakeSortBody(props: {
  readonly taskId: string
  readonly bodyHead: string
  readonly className?: string
}): ReactElement {
  const request = useIntakeRequest(props.taskId)
  const quoted = request.kind === "known" ? `「${request.text}」` : ""
  const text = `${quoted}${props.bodyHead}`
  return <>{text !== "" && <p className={props.className}>{text}</p>}</>
}

/** 依頼の文の全文。Markdown として解釈しない。 */
export function TaskIntakeDetailRequest(props: { readonly taskId: string }): ReactElement {
  const request = useIntakeRequest(props.taskId)
  return (
    <>
      {request.kind === "known" && <p className={styles["task-intake-request"]}>{request.text}</p>}
    </>
  )
}
