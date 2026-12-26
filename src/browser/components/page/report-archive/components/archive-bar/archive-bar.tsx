// 紙の下の帯。締めのひとことの吹き出しと、開いた1件への操作。吹き出しの有無で高さを変えない。

import type { ReactElement, ReactNode } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { TrashIcon } from "../../../../ui/icon/icon.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "./archive-bar.module.css"

export function ArchiveBar(props: {
  readonly speech: ReactNode
  readonly failed: boolean
  readonly onDelete: () => void
  readonly onAsk: () => void
}): ReactElement {
  return (
    <div className={styles["bar"]}>
      <div className={styles["speech"]}>{props.speech}</div>
      <div className={styles["actions"]}>
        {props.failed && (
          <Text element="p" size="secondary" tone="state-warn" weight="normal" className="">
            消せませんでした
          </Text>
        )}
        <Button
          variant="ghost"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className=""
          onClick={props.onDelete}
        >
          <TrashIcon />
          消す
        </Button>
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className=""
          onClick={props.onAsk}
        >
          このレポートについて聞く
        </Button>
      </div>
    </div>
  )
}
