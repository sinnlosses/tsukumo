// 「答え直す」のボタン。答えの投稿とカードの段の CSS が子の `button` を当てるので、`Button` を根に直に返す。

import type { ReactElement } from "react"

import { Button } from "../../../../ui/button/button.tsx"

const REDO_LABEL = "答え直す"

export function RedoAnswerButton(props: { readonly onRedo: () => void }): ReactElement {
  return (
    <Button
      variant="ghost"
      size="secondary"
      pressed="none"
      disabled={false}
      disclosure={{ kind: "none" }}
      title={REDO_LABEL}
      className=""
      onClick={props.onRedo}
    >
      {REDO_LABEL}
    </Button>
  )
}
