// 表情と画像の行（顔・ミニ立ち絵・背景）を消す前の確かめ。「消す」を押した直後だけ組み立て、押した位置に添う小さな吹き出しとして出す。
//
// 画面全体は覆わず、押した口の位置（`anchor`）から自分で位置を決める。
// top layer に出すので、`.character-card` の `overflow: hidden` には切り取られない。
// backdrop は透明にして、画面を暗く覆わずに「外側クリックで閉じる」だけを借りる。

import type { ReactElement } from "react"
import { clamp } from "remeda"

import { Button } from "../../../../ui/button/button.tsx"
import { Dialog, type DialogPlacement } from "../../../../ui/dialog/dialog.tsx"
import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import characterStyles from "../../character.module.css"
import styles from "./character-edit.module.css"

/** 吹き出しの幅（見本の実測）。 */
const CONFIRM_WIDTH = 300
/** ビューポートの端から確保する余白。右端の列・下端に近いカードでも横スクロールを出さない。 */
const VIEWPORT_MARGIN = 16
/** 吹き出しの高さの見積もり（下に置くか上に置くかを決めるためだけの値。実寸は内容で決まる）。 */
const ESTIMATED_HEIGHT = 190

type PortraitClearConfirmProps = {
  /** 押した「消す」アイコンを含むカードの位置（開いた瞬間の1回だけ測ったもの）。 */
  readonly anchor: DOMRect
  /** 下に置くときの吹き出しの上端を、`anchor` の上端から高さのどれだけ下げた所に置くか（0〜1）。カードは重ねて添い、口の行は 1 で口を隠さず真下に置く。 */
  readonly edgeAt: number
  readonly ariaLabel: string
  /** 縮図の横に出す見出し。 */
  readonly heading: string
  /** 消したあとどうなるかの一文。 */
  readonly note: string
  readonly thumbnailUrl: string
  /** 確かめの「消す」を押したとき。 */
  readonly onConfirm: () => void
  /** 「キャンセル」・Esc・外側のクリックのいずれでも呼ばれる（開いているかは呼び出し側が持つ）。 */
  readonly onClose: () => void
}

/** 開いた状態で組み立てられる部品。閉じるときは呼び出し側がこの部品ごと外す。 */
export function PortraitClearConfirm(props: PortraitClearConfirmProps): ReactElement {
  return (
    <Dialog
      open={true}
      ariaLabel={props.ariaLabel}
      backdrop="clear"
      placement={anchoredPlacement(props.anchor, props.edgeAt)}
      onClose={props.onClose}
      className={styles["character-clear-confirm"]}
    >
      <HStack
        element="div"
        name={{ kind: "none" }}
        gap="md"
        align="center"
        justify="start"
        wrap="nowrap"
        className=""
      >
        <img
          className={styles["character-clear-confirm-portrait"]}
          src={props.thumbnailUrl}
          alt=""
        />
        <Text element="span" size="secondary" tone="inherit" weight="bold" className="">
          {props.heading}
        </Text>
      </HStack>
      <Text
        element="p"
        size="action"
        tone="ink-quiet"
        weight="inherit"
        className={styles["character-clear-confirm-note"]}
      >
        {props.note}
      </Text>
      <HStack
        element="div"
        name={{ kind: "none" }}
        gap="sm"
        align="stretch"
        justify="end"
        wrap="nowrap"
        className=""
      >
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={characterStyles["character-button-outline"]}
          onClick={props.onClose}
        >
          キャンセル
        </Button>
        <Button
          variant="destructive"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["character-clear-confirm-ok"]}
          onClick={props.onConfirm}
        >
          <Text element="span" size="inherit" tone="inherit" weight="bold" className="">
            消す
          </Text>
        </Button>
      </HStack>
    </Dialog>
  )
}

/**
 * `anchor` から吹き出しの固定位置を計算する。カードの右下寄りに添わせつつ、ビューポートの外へ
 * はみ出さないよう左右・上下を詰める（`anchor` は `position: fixed` と同じ座標系。座標は
 * `<Dialog placement={{ kind: "at" }}>` が inline style へ置く）。
 */
function anchoredPlacement(anchor: DOMRect, edgeAt: number): DialogPlacement {
  const maxLeft = Math.max(window.innerWidth - CONFIRM_WIDTH - VIEWPORT_MARGIN, VIEWPORT_MARGIN)
  const left = clamp(anchor.left, { min: VIEWPORT_MARGIN, max: maxLeft })

  const below = anchor.top + anchor.height * edgeAt
  const fitsBelow = below + ESTIMATED_HEIGHT <= window.innerHeight - VIEWPORT_MARGIN
  const top = fitsBelow
    ? below
    : Math.max(VIEWPORT_MARGIN, anchor.top - ESTIMATED_HEIGHT + anchor.height * (1 - edgeAt))

  return { kind: "at", top, left }
}
