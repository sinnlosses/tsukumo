// キャラクター画面の画像1枚の行（顔・ミニ立ち絵・背景）。
// 縮図（または空の枠）と、口は「差し替える」と「消す」の2つだけ。
// 「消す」は押しただけでは送らず、口の行の位置に添う確かめの吹き出しを開き、その中の「消す」で初めて `field.onClear` を呼ぶ。

import { type ReactElement, useRef, useState } from "react"

import { useReadableImage } from "../../../../../hooks/use-readable-image.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { TrashIcon, UploadIcon } from "../../../../ui/icon/icon.tsx"
import { ImageZoom } from "../../../../ui/image-zoom/image-zoom.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import characterStyles from "../../character.module.css"
import { IMAGE_CLEAR_NOTE, imageClearHeading } from "../../domain/character-edit-copy.ts"
import type { ImageFieldModel } from "../../domain/character-edit-model.ts"
import styles from "./character-edit.module.css"
import { PortraitClearConfirm } from "./portrait-clear-confirm.tsx"

const THUMBNAIL_CLASS = {
  face: { preview: "character-face-field-preview", blank: "character-face-field-blank" },
  mini: { preview: "character-mini-field-preview", blank: "character-mini-field-blank" },
  background: { preview: "character-background-preview", blank: "character-background-blank" },
} as const satisfies Record<
  ImageFieldModel["kind"],
  { readonly preview: string; readonly blank: string }
>

type ConfirmClear =
  | { readonly kind: "closed" }
  | { readonly kind: "open"; readonly anchor: DOMRect }

export function ImageField(props: {
  readonly field: ImageFieldModel
  readonly disabled: boolean
}): ReactElement {
  const { field, disabled } = props
  const thumbnail = THUMBNAIL_CLASS[field.kind]
  const preview = useReadableImage(field.image.kind === "absent" ? [] : [field.image.url])
  const [zoomed, setZoomed] = useState(false)
  // 消す前の確かめの吹き出し。開いているかと、開いた瞬間に測った口の行の位置を一緒に持つ。
  const actionsRef = useRef<HTMLDivElement>(null)
  const [confirmClear, setConfirmClear] = useState<ConfirmClear>({ kind: "closed" })

  return (
    <HStack
      element="div"
      name={{ kind: "none" }}
      gap="lg"
      align="center"
      justify="start"
      wrap="wrap"
      className=""
    >
      {preview.src === undefined ? (
        <span className={styles[thumbnail.blank]} />
      ) : (
        <button
          type="button"
          className={characterStyles["character-zoom-trigger"]}
          aria-label={`${field.subject}を拡大`}
          onClick={() => setZoomed(true)}
        >
          <img
            className={styles[thumbnail.preview]}
            src={preview.src}
            alt={field.subject}
            onError={preview.onError}
          />
        </button>
      )}
      <VStack
        element="div"
        name={{ kind: "none" }}
        gap="sm"
        align="stretch"
        justify="start"
        wrap="nowrap"
        className=""
      >
        {field.image.kind === "absent" && (
          <Text element="span" size="secondary" tone="inherit" weight="inherit" className="">
            {field.image.note}
          </Text>
        )}
        {field.rejection.kind === "shown" && (
          <Text element="span" size="secondary" tone="state-ng" weight="inherit" className="">
            {field.rejection.text}
          </Text>
        )}
        <div ref={actionsRef}>
          <HStack
            element="div"
            name={{ kind: "none" }}
            gap="sm"
            align="stretch"
            justify="start"
            wrap="wrap"
            className=""
          >
            <label className={characterStyles["character-button"]}>
              <UploadIcon />
              差し替える
              <input
                type="file"
                className={characterStyles["character-card-file"]}
                aria-label={`${field.subject}を差し替える`}
                accept={field.accept}
                disabled={disabled}
                onChange={(event) => {
                  field.onPick(event.currentTarget)
                }}
              />
            </label>
            {field.image.kind !== "absent" && (
              <Button
                variant="destructive"
                size="secondary"
                pressed="none"
                disabled={disabled}
                ariaLabel={`${field.subject}を消す`}
                disclosure={{ kind: "none" }}
                className={characterStyles["character-button-outline"]}
                onClick={() => {
                  const anchor = actionsRef.current?.getBoundingClientRect()
                  if (anchor !== undefined) {
                    setConfirmClear({ kind: "open", anchor })
                  }
                }}
              >
                <TrashIcon />
                消す
              </Button>
            )}
          </HStack>
        </div>
      </VStack>
      {zoomed && field.image.kind === "present" && (
        <ImageZoom
          src={field.image.url}
          alt={field.subject}
          size="modest"
          fallback={{ kind: "none" }}
          onClose={() => setZoomed(false)}
        />
      )}
      {confirmClear.kind === "open" && field.image.kind === "present" && (
        <PortraitClearConfirm
          anchor={confirmClear.anchor}
          edgeAt={1}
          ariaLabel={`${field.subject}を消す`}
          heading={imageClearHeading(field.subject)}
          note={IMAGE_CLEAR_NOTE[field.kind]}
          thumbnailUrl={field.image.url}
          onConfirm={() => {
            field.onClear()
            setConfirmClear({ kind: "closed" })
          }}
          onClose={() => {
            setConfirmClear({ kind: "closed" })
          }}
        />
      )}
    </HStack>
  )
}
