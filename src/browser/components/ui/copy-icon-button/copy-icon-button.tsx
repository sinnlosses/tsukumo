// 文をクリップボードへ写す絵だけの小さなボタン。写ったことは、短い間だけ絵を check に変えて示す。
// 写す・印を保つ長さ・読み上げは Astryx の useClipboard に任せ、CodeBlock のコピーのボタンとそろえる。

import { useClipboard } from "@astryxdesign/core/hooks"
import type { ReactElement } from "react"

import { CheckIcon, CopyIcon } from "../icon/icon.tsx"
import { SmallIconButton } from "../small-icon-button/small-icon-button.tsx"

/** Astryx の CodeBlock のコピーのボタンが ja-JP で出す文言と同じ。 */
const COPIED_LABEL = "コピーしました"

export function CopyIconButton(props: {
  readonly text: string
  /** 読み上げの名前。同じ場所にボタンが並ぶときに見分けられるように渡す。既定は「コピー」。 */
  readonly label?: string
}): ReactElement {
  const { copy, isCopied } = useClipboard({ announce: COPIED_LABEL })

  return (
    <SmallIconButton
      label={isCopied ? COPIED_LABEL : (props.label ?? "コピー")}
      tooltip="コピー"
      onClick={() => {
        void copy(props.text)
      }}
    >
      {isCopied ? <CheckIcon /> : <CopyIcon />}
    </SmallIconButton>
  )
}
