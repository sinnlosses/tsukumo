// 帯の左上のキャラクターの顔と、押すと開くキャラクターの選択メニューのロジック。
// 送るのは `session.switchCharacter`（起こし直し）。
//
// 開閉は `usePopover` に任せる。

import { useRef, type RefCallback, type RefObject } from "react"
import { doNothing } from "remeda"

import { FRAME_ERROR_REASON } from "../../../../../shared/frame-error-reason.ts"
import { characterFaceInfo, type CharacterFaceInfo } from "../../../../domain/character-face.ts"
import { usePopover } from "../../../../hooks/use-popover.ts"
import { useRestartRefused, useSession } from "../../../../stores/session.ts"

type CharacterPickerOption = {
  readonly name: string
  readonly label: string
  readonly face: CharacterFaceInfo
  readonly inUse: boolean
}

export type ScreenNavCharacterPicker = {
  /** いまのパックの顔（顔の無いパックでは `<CharacterFace>` が何も描かない）。 */
  readonly face: CharacterFaceInfo
  /** 読み上げに渡す名前（いまのキャラクターの名前を添える）。 */
  readonly label: string
  readonly open: boolean
  readonly options: readonly CharacterPickerOption[]
  /** `restartRefused` の間は選べない（起こし直しなので）。 */
  readonly blocked: boolean
  readonly blockedTitle?: string
  readonly onToggle: () => void
  /** フォーカスは動かさずに閉じる（頭の1行から切り替え画面を開いたときに、選択メニューを残さない）。 */
  readonly close: () => void
  readonly onPick: (name: string) => void
  /** Esc で閉じたときにフォーカスを戻す顔の DOM を預ける口。 */
  readonly toggleRef: RefCallback<HTMLButtonElement>
  /** 顔とメニューを包む箱。この外を押すか、この外へフォーカスが移ると閉じる。 */
  readonly rootRef: RefObject<HTMLDivElement | null>
}

const PICKER_LABEL = "キャラクターを選ぶ"

export function useCharacterPicker(): ScreenNavCharacterPicker {
  const dispatch = useSession((session) => session.dispatch)
  const character = useSession((session) => session.state.character)
  const packs = useSession((session) => session.state.characterPacks)
  const restartRefused = useRestartRefused()
  const rootRef = useRef<HTMLDivElement>(null)
  const { open, onToggle, close, toggleRef } = usePopover({
    rootRef,
    focusOutside: true,
    onReset: doNothing,
  })

  const face = characterFaceInfo(character)
  return {
    face,
    label: face.alt === "" ? PICKER_LABEL : `${PICKER_LABEL}（いまは ${face.alt}）`,
    open,
    options: packs.map((pack) => ({
      name: pack.name,
      label: pack.label,
      face: characterFaceInfo(pack.character),
      inUse: pack.inUse,
    })),
    blocked: restartRefused,
    blockedTitle: restartRefused ? FRAME_ERROR_REASON.switchDuringTurn : undefined,
    onToggle,
    close,
    onPick: (name) => {
      close()
      const picked = packs.find((pack) => pack.name === name)
      if (!restartRefused && picked !== undefined && !picked.inUse) {
        void dispatch.session.switchCharacter({ name })
      }
    },
    toggleRef,
    rootRef,
  }
}
