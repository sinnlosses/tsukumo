// `<CharacterEdit>` のロジック。
// 一覧で選んでいるパック（使用中とは限らない）の姿を、名乗り・表情のカード・差し色・背景・顔・ミニ立ち絵へ畳み、選んだ画像を data URL にして送る呼び先と一緒に返す。
//
// `characterPack.*` の手続きはどれも書き込む先のパックの名前（`pack`）を持ち、選んでいるパックの名前を入れる。
// 使用中以外を直しても使用中の姿は変わらない。
// ここは選んだ画像を data URL にして渡すだけで、素材をブラウザ側に持ち続けない。
// 画像の中身（種類・大きさ）の検証はサーバ側で、断られたら選んだ欄に一言を出す。
// 欄ごとの上限（`IMAGE_MAX_BYTES`）を超えるファイルは読まずに、サーバに断られたときと同じ一言にする（`/ws` のメッセージの上限を超えると接続ごと切れるため）。
//
// `default` には消す口を出さない（立ち絵が必ず要る1つ。`REQUIRED_EXPRESSIONS`）。
//
// 16進の色をここに書かない。定義に無い差し色の初期値は `--accent` から読む（`readAccentColor`）。
// `--accent` はキャラクターを切り替えたとき（起こし直しで作り直る）しか変わらないので、マウント時に1回だけ読んで `accentFallback` に持つ。
//
// 差し色の引きずり中の上書きと送信のまとめは `useHeldAccent`。

import { useState } from "react"

import { MAX_BACKGROUND_BYTES } from "../../../../../../shared/character-pack/character-background.ts"
import type { CharacterPackName } from "../../../../../../shared/character-pack/character-pack-name.ts"
import type {
  CharacterInfo,
  CharacterPackRemoval,
  UnreadableDefinition,
} from "../../../../../../shared/character-pack/character.ts"
import {
  expressionRoleName,
  expressionRoleWithLabel,
} from "../../../../../../shared/character-pack/expression-choice.ts"
import { EXPRESSIONS, type Expression } from "../../../../../../shared/character-pack/expression.ts"
import { MAX_PORTRAIT_BYTES } from "../../../../../../shared/character-pack/portrait-image.ts"
import type { CommandClient } from "../../../../../../shared/rpc.ts"
import { readAccentColor } from "../../../../../stores/appearance-color-root.ts"
import {
  useRestartRefused,
  useSession,
  type SessionDispatch,
} from "../../../../../stores/session.ts"
import type { AccentSwatchModel } from "../../domain/accent-swatch-model.ts"
import {
  BACKGROUND_FILE_ACCEPT,
  BACKGROUND_LABEL,
  DELETE_COPY,
  FACE_FILE_ACCEPT,
  FACE_LABEL,
  IMAGE_REJECTED_NOTE,
  MINI_FILE_ACCEPT,
  MINI_LABEL,
  NOT_EDITABLE_NOTE,
  SWITCH_BLOCKED_TITLE,
  unreadableDefinitionNote,
} from "../../domain/character-edit-copy.ts"
import type {
  CharacterDeleteBandModel,
  CharacterEditModel,
  CharacterProfileModel,
  ChatAccentResetModel,
  ExpressionLabelsEditModel,
  ImageFieldModel,
} from "../../domain/character-edit-model.ts"
import { readPickedImage, takePickedFile } from "../../domain/picked-image.ts"
import { portraitCards } from "../../domain/portrait-card.ts"
import { useHeldAccent } from "./use-held-accent.ts"
import { useItemEdit } from "./use-item-edit.ts"
import { useSelectedPack } from "./use-selected-pack.ts"

export function useCharacterEdit(): CharacterEditModel {
  const dispatch = useSession((session) => session.dispatch)
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const [rejected, setRejected] = useState<RejectedImage>({ kind: "none" })
  const selected = useSelectedPack()
  const restartRefused = useRestartRefused()
  const screenAccent = useHeldAccent(
    async ({ pack, target, color }) => {
      const result = await dispatchAwaited((client) =>
        client.characterPack.setAccent({ pack, target, color }),
      )
      return result.kind === "ok"
    },
    selected.kind === "waiting" ? undefined : selected.character,
  )
  // 差し色が定義に無いパックの初期値（`--accent`）。読みは描画の外（マウント時の1回）に置く。
  const [accentFallback] = useState(readAccentColor)

  const items = useItemEdit()

  if (selected.kind === "waiting" || items === undefined) {
    return { kind: "waiting" }
  }

  const character = selected.character
  const pack = character.pack
  const heldScreen = screenAccent.held

  const disabled = !character.editable
  const sendImage = async (
    target: ImageTarget,
    file: File,
    send: (client: CommandClient, image: string) => Promise<unknown>,
  ): Promise<void> => {
    setRejected({ kind: "none" })
    const reading = await readPickedImage(file, IMAGE_MAX_BYTES[target.kind])
    switch (reading.kind) {
      case "unreadable": {
        return
      }
      case "too-large": {
        setRejected({ kind: "rejected", pack, target })
        return
      }
      case "read": {
        const result = await dispatchAwaited((client) => send(client, reading.image))
        if (result.kind !== "ok") {
          setRejected({ kind: "rejected", pack, target })
        }
        return
      }
    }
  }
  const pickImage =
    (target: ImageTarget, send: (client: CommandClient, image: string) => Promise<unknown>) =>
    (input: HTMLInputElement): void => {
      const file = takePickedFile(input)
      if (file !== undefined) {
        void sendImage(target, file, send)
      }
    }
  const rejectedTarget = rejectedTargetIn(rejected, pack)

  const cards = portraitCards(character, {
    pick: (expression, file) => {
      void sendImage({ kind: "portrait", expression }, file, (client, image) =>
        client.characterPack.setPortrait({ pack, expression, image }),
      )
    },
    clear: (expression) => {
      void dispatch.characterPack.clearPortrait({ pack, expression })
    },
  })

  const editExpressionLabels: ExpressionLabelsEditModel = disabled
    ? { kind: "hidden" }
    : {
        kind: "shown",
        rows: EXPRESSIONS.map((expression) => ({
          expression,
          role: expressionRoleName(expression),
          label: character.expressions.find((choice) => choice.name === expression)?.label ?? "",
        })),
        onSubmit: (labels) => {
          void dispatch.characterPack.setExpressionLabels({ pack, labels })
        },
      }

  // 仕事の差し色（`accent`）。無ければ `--accent`（既定値）に落ちる。
  const workAccentValue = heldScreen.work ?? character.accent ?? accentFallback
  const workAccent: AccentSwatchModel = {
    inputId: "character-screen-accent-work",
    label: "仕事",
    value: workAccentValue,
    onChange: (color) => {
      screenAccent.hold(pack, "work", { kind: "set", color })
    },
  }

  // 雑談の差し色（`chatAccent`）。持たないパックでは仕事の差し色をそのまま見本に出す。
  // 「仕事と同じ」であることが色そのもので伝わり、ドラッグ中の仕事の値も追いかける。
  const hasChatAccent = heldScreen.chat !== undefined || character.chatAccent !== undefined
  const chatAccent: AccentSwatchModel = {
    inputId: "character-screen-accent-chat",
    label: "雑談",
    value: heldScreen.chat ?? character.chatAccent ?? workAccentValue,
    onChange: (color) => {
      screenAccent.hold(pack, "chat", { kind: "set", color })
    },
  }
  const resetChatAccent: ChatAccentResetModel = hasChatAccent
    ? {
        kind: "shown",
        onClick: () => {
          screenAccent.hold(pack, "chat", { kind: "reset" })
          void dispatch.characterPack.clearChatAccent({ pack })
        },
      }
    : { kind: "hidden" }

  const face: ImageFieldModel = {
    kind: "face",
    subject: "顔",
    accept: FACE_FILE_ACCEPT,
    image:
      character.face === undefined
        ? { kind: "absent", note: FACE_LABEL.absent }
        : { kind: "present", url: character.face },
    rejection:
      rejectedTarget.kind === "face"
        ? { kind: "shown", text: IMAGE_REJECTED_NOTE.face }
        : { kind: "none" },
    onPick: pickImage({ kind: "face" }, (client, image) =>
      client.characterPack.setFace({ pack, image }),
    ),
    onClear: () => {
      void dispatch.characterPack.clearFace({ pack })
    },
  }

  // 縮図は定義に `mini` を持つときだけ。持たないときの `character.mini` は `portraits.default` の URL なので、縮図にしない。
  const mini: ImageFieldModel = {
    kind: "mini",
    subject: "ミニ立ち絵",
    accept: MINI_FILE_ACCEPT,
    image:
      character.hasOwnMini && character.mini !== undefined
        ? { kind: "present", url: character.mini }
        : { kind: "absent", note: MINI_LABEL.absent },
    rejection:
      rejectedTarget.kind === "mini"
        ? { kind: "shown", text: IMAGE_REJECTED_NOTE.mini }
        : { kind: "none" },
    onPick: pickImage({ kind: "mini" }, (client, image) =>
      client.characterPack.setMini({ pack, image }),
    ),
    onClear: () => {
      void dispatch.characterPack.clearMini({ pack })
    },
  }

  const background: ImageFieldModel = {
    kind: "background",
    subject: "背景",
    accept: BACKGROUND_FILE_ACCEPT,
    image:
      character.background === undefined
        ? { kind: "absent", note: BACKGROUND_LABEL.absent }
        : { kind: "present", url: character.background.image },
    rejection:
      rejectedTarget.kind === "background"
        ? { kind: "shown", text: IMAGE_REJECTED_NOTE.background }
        : { kind: "none" },
    onPick: pickImage({ kind: "background" }, (client, image) =>
      client.characterPack.setBackground({ pack, image }),
    ),
    onClear: () => {
      void dispatch.characterPack.clearBackground({ pack })
    },
  }

  const deleteBand: CharacterDeleteBandModel =
    selected.removal === "none"
      ? { kind: "hidden" }
      : deleteBandOf(selected.removal, character, selected.inUse, dispatch)

  const profile: CharacterProfileModel = {
    name: character.name,
    id: pack,
    face:
      character.face === undefined ? { kind: "absent" } : { kind: "shown", url: character.face },
    inUse: selected.inUse,
    tagline:
      character.tagline === undefined || character.tagline === ""
        ? { kind: "absent" }
        : { kind: "shown", text: character.tagline },
    note: profileNote(selected, disabled),
    switchTo: selected.inUse
      ? { kind: "hidden" }
      : {
          kind: "shown",
          disabled: restartRefused,
          title: restartRefused ? SWITCH_BLOCKED_TITLE : undefined,
          onSwitch: () => {
            void dispatch.session.switchCharacter({ name: pack })
          },
        },
    editProfile: disabled
      ? { kind: "hidden" }
      : {
          kind: "shown",
          name: character.definedName ?? "",
          tagline: character.tagline ?? "",
          onSubmit: (name, tagline) => {
            void dispatch.characterPack.setProfile({ pack, name, tagline })
          },
        },
    editPersona: disabled
      ? { kind: "hidden" }
      : {
          kind: "shown",
          persona: selected.personaBody,
          onSubmit: async (persona) => {
            const result = await dispatchAwaited((client) =>
              client.characterPack.setPersona({ pack, persona }),
            )
            return result.kind === "ok" ? { kind: "saved" } : { kind: "kept" }
          },
        },
  }

  return {
    kind: "ready",
    profile,
    disabled,
    cards,
    editExpressionLabels,
    portraitRejection:
      rejectedTarget.kind === "portrait"
        ? {
            kind: "shown",
            text: IMAGE_REJECTED_NOTE.portrait(
              expressionRoleWithLabel(character.expressions, rejectedTarget.expression),
            ),
          }
        : { kind: "none" },
    workAccent,
    chatAccent,
    resetChatAccent,
    face,
    mini,
    background,
    items,
    deleteBand,
  }
}

/** 書き込みを断られた画像の欄。 */
type ImageTarget =
  | { readonly kind: "face" }
  | { readonly kind: "mini" }
  | { readonly kind: "background" }
  | { readonly kind: "portrait"; readonly expression: Expression }

/** 欄ごとの画像の上限（バイト）。サーバが同じ欄で断る上限と同じ値。 */
const IMAGE_MAX_BYTES = {
  face: MAX_PORTRAIT_BYTES,
  mini: MAX_PORTRAIT_BYTES,
  background: MAX_BACKGROUND_BYTES,
  portrait: MAX_PORTRAIT_BYTES,
} as const satisfies Record<ImageTarget["kind"], number>

/** 断られた画像と、そのときのパック（一覧で別のパックを選んだら出さない）。 */
type RejectedImage =
  | { readonly kind: "none" }
  | { readonly kind: "rejected"; readonly pack: CharacterPackName; readonly target: ImageTarget }

function rejectedTargetIn(
  rejected: RejectedImage,
  pack: CharacterPackName,
): ImageTarget | { readonly kind: "none" } {
  return rejected.kind === "rejected" && rejected.pack === pack ? rejected.target : { kind: "none" }
}

/** 名乗りの下の一言。変えられない理由が定義の読めないことなら、その理由を先に出す。 */
function profileNote(
  selected: {
    readonly character: CharacterInfo
    readonly unreadableDefinition?: UnreadableDefinition
  },
  disabled: boolean,
): CharacterProfileModel["note"] {
  if (selected.unreadableDefinition !== undefined) {
    return {
      kind: "shown",
      text: unreadableDefinitionNote(selected.character.pack, selected.unreadableDefinition),
    }
  }
  return disabled ? { kind: "shown", text: NOT_EDITABLE_NOTE } : { kind: "none" }
}

/**
 * キャラクターを消す／同梱に戻す帯とダイアログの文言・押せるか・送り先を畳む（`removal` が `"none"` でないときだけ呼ぶ）。
 * 打った id が一致するかどうかの判定は `CharacterDeleteConfirm` が持つ。
 */
function deleteBandOf(
  removal: Exclude<CharacterPackRemoval, "none">,
  character: CharacterInfo,
  inUse: boolean,
  dispatch: SessionDispatch,
): CharacterDeleteBandModel {
  const copy = DELETE_COPY[removal]
  const name = character.name
  return {
    kind: "shown",
    pack: character.pack,
    heading: copy.heading,
    note: copy.note,
    buttonLabel: `${name}を${copy.verb}`,
    dialogHeading: `${name}を${copy.dialogQuestion}`,
    dialogNote: copy.dialogNote(character.expressionsWithPortrait.length),
    okLabel: copy.verb,
    face:
      character.face === undefined ? { kind: "absent" } : { kind: "shown", url: character.face },
    disabled: inUse,
    title: inUse ? copy.blockedTitle : undefined,
    onSubmit: () => {
      void dispatch.characterPack.delete({ pack: character.pack })
    },
  }
}
