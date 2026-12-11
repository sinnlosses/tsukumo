// キャラビュー本体の器。立ち絵（<Portrait>）と席のアイテム（<ItemSeats>）を置く。セリフは会話の流れに出るので、広い画面のここには吹き出しを置かない。
//
// 立ち絵の素材（URL）が無いときは `<Portrait>` を出さない。
//
// 狭い画面（760px 以下）では立ち絵の代わりに `<PhoneBalloon>`（全身の立ち絵と、声の1件を受ける吹き出しの席。素材が無いときだけ顔）を出す（どちらを出すかは CSS の `@media`）。

import type { ReactElement } from "react"

import { Portrait } from "../../../../frame/portrait.tsx"
import { HStack } from "../../../../ui/h-stack/h-stack.tsx"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import styles from "./character-view.module.css"
import type { CharacterViewModel } from "./hooks/use-character-view.ts"
import { ItemSeats } from "./item-seat-list.tsx"
import { FailShade, Manpu } from "./manpu.tsx"
import { PhoneBalloon } from "./phone-balloon.tsx"
type PresentationalCharacterViewProps = CharacterViewModel

const PRESS_TO_NEWEST = "（押すと、いまの一言へ戻る）"
const PRESS_TO_PINNED = "（押すと、選んだ一言の出方をもう一度）"

export function PresentationalCharacterView({
  portraitImage,
  altText,
  expression,
  motion,
  listeningPose,
  speakerName,
  pinnedSpeech,
  onPortraitPress,
  manpu,
  onManpuShown,
  face,
  seats,
  packFaceAt,
}: PresentationalCharacterViewProps): ReactElement {
  const portraitProps = {
    altText,
    expression,
    motion,
    className: styles["portrait"],
  }
  const press = {
    label: `${speakerName ?? altText}${pinnedSpeech === undefined ? PRESS_TO_NEWEST : PRESS_TO_PINNED}`,
    onPress: onPortraitPress,
  }
  const failShade =
    portraitImage !== undefined && manpu.kind === "shown" && manpu.manpu === "shock" ? (
      <FailShade key={manpu.at} url={portraitImage.url} />
    ) : undefined
  const stagePortrait = portraitImage !== undefined && (
    <Portrait
      url={portraitImage.url}
      fallbackUrl={portraitImage.fallbackUrl}
      {...portraitProps}
      listening={listeningPose}
      overlay={failShade}
      press={press}
    />
  )
  return (
    <VStack
      element="div"
      name={{ kind: "none" }}
      gap="sm"
      align="stretch"
      justify="start"
      wrap="nowrap"
      className={styles["character-region"]}
    >
      <PhoneBalloon
        portraitImage={portraitImage}
        altText={altText}
        expression={expression}
        motion={motion}
        face={face}
        seats={seats}
        faceAt={packFaceAt}
        press={press}
        overlay={failShade}
      />
      <div className={styles["character-stage"]} data-character-stage="">
        <HStack
          element="div"
          name={{ kind: "none" }}
          gap="none"
          align="end"
          justify="start"
          wrap="wrap"
          className={styles["character-layout"]}
        >
          {stagePortrait}
        </HStack>
        {(portraitImage !== undefined || face.url !== undefined) && manpu.kind === "shown" && (
          <Manpu
            key={manpu.at}
            manpu={manpu.manpu}
            faceAt={manpu.faceAt}
            onShown={(shown) => {
              onManpuShown(shown, manpu.voice)
            }}
          />
        )}
      </div>
      <ItemSeats seats={seats} portraitShown={portraitImage !== undefined} />
    </VStack>
  )
}
