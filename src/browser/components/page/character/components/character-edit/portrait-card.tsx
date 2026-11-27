// キャラクター画面の表情のカード1枚。
//
// - 立ち絵がある表情: 立ち絵と名前。右上の「差し替える」「消す」のアイコンは、カードに乗せたとき・カードの中にフォーカスがあるときだけ出す（`:hover` / `:focus-within`。キーボードでも Tab で口に入ると出る）
// - 立ち絵がまだ無い表情: その表情の名前を書いた点線の空欄。枠そのものが選ぶ口になる
//
// どちらのカードにも画像を落とせる（落とすと差し替え・足す）。
//
// 「消す」は押しただけでは送らない。
// 押すとカードの位置を測って確かめの吹き出し（`PortraitClearConfirm`）を開き、その中の「消す」で初めて `card.clear.onClear` を呼ぶ。

import clsx from "clsx"
import { type DragEvent, type ReactElement, useRef, useState } from "react"

import { Portrait } from "../../../../frame/portrait.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { PlusIcon, TrashIcon, UploadIcon } from "../../../../ui/icon/icon.tsx"
import { ImageZoom } from "../../../../ui/image-zoom/image-zoom.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import characterStyles from "../../character.module.css"
import type { PortraitCardModel } from "../../domain/character-edit-model.ts"
import styles from "./character-edit.module.css"
import { PortraitClearConfirm } from "./portrait-clear-confirm.tsx"

/** `<input type="file">` に出す受け付ける種類。中身の検証はサーバ側で、ここは選ぶときの絞り込みだけ。 */
const PORTRAIT_FILE_ACCEPT = ".svg,.png,.gif"

/** 空欄のカードの名前の下に添える字。 */
const BLANK_HINT = "選ぶか、画像をここにドロップ"

export function PortraitCard(props: {
  readonly card: PortraitCardModel
  readonly disabled: boolean
}): ReactElement {
  const { card, disabled } = props
  // 消す前の確かめの吹き出し。開いているかと、開いた瞬間に測った位置を一緒に持つ。
  const cardRef = useRef<HTMLElement>(null)
  const [zoomed, setZoomed] = useState(false)
  const [confirmClear, setConfirmClear] = useState<{ readonly anchor: DOMRect } | undefined>(
    undefined,
  )

  // 画像を落とせるのは変えられるパックだけ（`preventDefault` しない ＝ 落とせない）。
  const onDragOver = (event: DragEvent): void => {
    if (!disabled) {
      event.preventDefault()
    }
  }
  const onDrop = (event: DragEvent): void => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (!disabled && file !== undefined) {
      card.onDropFile(file)
    }
  }

  const fileInput = (
    <input
      type="file"
      className={characterStyles["character-card-file"]}
      aria-label={card.pickAriaLabel}
      accept={PORTRAIT_FILE_ACCEPT}
      disabled={disabled}
      onChange={(event) => {
        card.onPick(event.currentTarget)
      }}
    />
  )

  if (card.image.kind === "blank") {
    return (
      <label
        className={clsx(characterStyles["character-card"], characterStyles["character-card-blank"])}
        data-expression={card.expression}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <span className={characterStyles["character-card-plus"]}>
          <PlusIcon />
        </span>
        <Text element="span" size="secondary" tone="ink" weight="inherit" className="">
          {card.role}
        </Text>
        {card.labelNote !== undefined && (
          <Text element="span" size="label" tone="inherit" weight="inherit" className="">
            {card.labelNote}
          </Text>
        )}
        <Text element="span" size="label" tone="inherit" weight="inherit" className="">
          {BLANK_HINT}
        </Text>
        {fileInput}
      </label>
    )
  }

  const clear = card.clear

  return (
    <>
      <figure
        ref={cardRef}
        className={characterStyles["character-card"]}
        data-expression={card.expression}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <button
          type="button"
          className={clsx(
            characterStyles["character-zoom-trigger"],
            styles["character-card-stage"],
          )}
          aria-label={`${card.fullName}を拡大`}
          onClick={() => setZoomed(true)}
        >
          <Portrait
            url={card.image.url}
            altText={card.fullName}
            expression={card.expression}
            motion={undefined}
            className={styles["character-card-portrait"]}
          />
        </button>
        <figcaption className={styles["character-card-label"]}>
          {card.role}
          {card.labelNote !== undefined && (
            <span className={styles["character-card-note"]}>{card.labelNote}</span>
          )}
        </figcaption>
        {card.badge.kind === "shown" && (
          <span className={styles["character-card-badge"]}>{card.badge.text}</span>
        )}
        <HStack
          element="div"
          name={{ kind: "none" }}
          gap="xs"
          align="stretch"
          justify="start"
          wrap="nowrap"
          className={characterStyles["character-card-actions"]}
        >
          {/* 見える字は無い（アイコンだけ）。どの表情のことかは読み上げに残すので、
              `<input>` 側に aria-label を置き、`title` で乗せたときの名前を出す。 */}
          <label className={characterStyles["character-card-action"]} title="差し替える">
            <UploadIcon />
            {fileInput}
          </label>
          {clear.kind === "shown" && (
            <Button
              variant="outline-soft-danger-veil"
              size="body"
              pressed="none"
              disabled={disabled}
              ariaLabel={clear.ariaLabel}
              disclosure={{ kind: "none" }}
              title="消す"
              className={styles["character-card-clear"]}
              onClick={() => {
                const anchor = cardRef.current?.getBoundingClientRect()
                if (anchor !== undefined) {
                  setConfirmClear({ anchor })
                }
              }}
            >
              <TrashIcon />
            </Button>
          )}
        </HStack>
      </figure>
      {zoomed && (
        <ImageZoom
          src={card.image.url}
          alt={card.fullName}
          size="modest"
          fallback={{ kind: "none" }}
          onClose={() => setZoomed(false)}
        />
      )}
      {confirmClear !== undefined && clear.kind === "shown" && (
        <PortraitClearConfirm
          anchor={confirmClear.anchor}
          edgeAt={0.55}
          ariaLabel="表情を消す"
          heading={`「${card.fullName}」を消しますか？`}
          note={`この表情を使う場面では「${clear.fallbackLabel}」が出ます。`}
          thumbnailUrl={card.image.url}
          onConfirm={() => {
            clear.onClear()
            setConfirmClear(undefined)
          }}
          onClose={() => {
            setConfirmClear(undefined)
          }}
        />
      )}
    </>
  )
}
