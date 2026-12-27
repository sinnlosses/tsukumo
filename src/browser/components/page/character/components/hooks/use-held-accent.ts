// 差し色1系統（画面の仕事 / 雑談のどちらか）の「引きずっている間は見た目だけ先に進め、送信は止めてから1回にまとめる」。
//
// 見た目（`<input>` の表示）はその場で更新し、送信は `useDebouncedCallback` で `ACCENT_DEBOUNCE_MS` まとめる。
// サーバが送信のたびに `character.json` を書き直すため。
//
// 見た目の上書きは、引きずり始めてから、送った色の結果が定義に反映されるまで効く。
// 手続きの応答は定義の書き換え（`character-changed`）より先に届くことがあるので、応答だけでは外さない。
// 定義の色も、続けて動かす間は前に送った色が遅れて届くので、定義の変化だけでも外さない。
// 断られた・届かなかったときは、定義が変わらないので応答で外す。

import { useState } from "react"

import type { AccentTarget } from "../../../../../../shared/character-pack/character-definition.ts"
import type { CharacterPackName } from "../../../../../../shared/character-pack/character-pack-name.ts"
import type { CharacterInfo } from "../../../../../../shared/character-pack/character.ts"
import { useDebouncedCallback } from "../../../../../hooks/use-debounced-callback.ts"

/** 差し色の送信をまとめる間隔。ドラッグ中の1回1回を送らず、離れてから1回にする。 */
const ACCENT_DEBOUNCE_MS = 200

/**
 * まとめて送る差し色1つ。
 * 書き込む先のパックは引きずった時点のものを値と一緒に持つ（まとめている間に一覧で別のパックを選んでも、別のパックへ書かない）。
 */
type PendingAccent = {
  readonly pack: CharacterPackName
  readonly target: AccentTarget
  readonly color: string
}

/** 上書き1欄分。 */
type HeldColor = {
  readonly color: string
  /** 定義に現れても反映待ちとみなす色（引きずり始めの定義の色と、送った色）。 */
  readonly stale: readonly (string | undefined)[]
  /** この上書きを作った操作。あとから動かした欄に、前の送りの応答を当てないために見分ける。 */
  readonly token: symbol
  /** 最後に動かした色の送りが受け付けられたか。 */
  readonly accepted: boolean
}

/** パック1つ分の上書き。引きずっていない欄は入っていない。 */
type PackHeld = { readonly [Target in AccentTarget]?: HeldColor }

/** `set` は色を動かして送る。`reset` は上書きを外すだけで送らない（送り先の側で戻す）。 */
type HeldAccentChange =
  | { readonly kind: "set"; readonly color: string }
  | { readonly kind: "reset" }

type HeldAccent = {
  /** 表示しているパックの、上書き中の色。 */
  readonly held: { readonly [Target in AccentTarget]?: string }
  readonly hold: (pack: CharacterPackName, target: AccentTarget, change: HeldAccentChange) => void
}

/** `shown` は表示しているパックの定義（まだ届いていなければ無い）。 */
export function useHeldAccent(
  send: (accent: PendingAccent) => Promise<boolean>,
  shown?: CharacterInfo,
): HeldAccent {
  // パックごとに分けて持つ（一覧で別のパックへ移ったとき、前のパックで引きずった色を持ち込まない）。
  const [allHeld, setHeld] = useState<Readonly<Record<string, PackHeld>>>({})

  const update = (
    pack: CharacterPackName,
    target: AccentTarget,
    next: (entry?: HeldColor) => HeldColor | undefined,
  ): void => {
    setHeld((current) => ({
      ...current,
      [pack]: { ...current[pack], [target]: next(current[pack]?.[target]) },
    }))
  }

  const sendHeld = async (accent: PendingAccent, token: symbol): Promise<void> => {
    const { pack, target, color } = accent
    update(pack, target, (entry) => entry && { ...entry, stale: [...entry.stale, color] })
    const accepted = await send(accent)
    update(pack, target, (entry) => {
      if (entry?.token !== token) {
        return entry
      }
      return accepted ? { ...entry, accepted } : undefined
    })
  }

  // 鍵は「パックと欄」の組（別のパックの同じ欄を続けて動かしても、前の値を落とさない）。
  const sendDebounced = useDebouncedCallback<
    string,
    { readonly accent: PendingAccent; readonly token: symbol }
  >((_key, { accent, token }) => {
    void sendHeld(accent, token)
  }, ACCENT_DEBOUNCE_MS)

  const entries = shown === undefined ? undefined : allHeld[shown.pack]
  const work = unreflected(entries?.work, shown?.accent)
  const chat = unreflected(entries?.chat, shown?.chatAccent)
  // 反映された上書きは描画中に捨てる。残すと、定義が引きずり始めの色へ戻ったときに効き直す。
  if (shown !== undefined && (work !== entries?.work || chat !== entries?.chat)) {
    setHeld((current) => ({ ...current, [shown.pack]: { work, chat } }))
  }

  return {
    held: { work: work?.color, chat: chat?.color },
    hold: (pack, target, change) => {
      if (change.kind === "reset") {
        update(pack, target, () => undefined)
        return
      }
      const token = Symbol()
      const definitionColor = target === "work" ? shown?.accent : shown?.chatAccent
      update(pack, target, (entry) => ({
        color: change.color,
        stale: entry?.stale ?? [definitionColor],
        token,
        accepted: false,
      }))
      sendDebounced(`${pack}/${target}`, {
        accent: { pack, target, color: change.color },
        token,
      })
    },
  }
}

/** 定義にまだ反映されていない上書き（反映されたものと、無いものは undefined）。 */
function unreflected(entry?: HeldColor, definitionColor?: string): HeldColor | undefined {
  const reflected =
    entry?.accepted === true &&
    (definitionColor === entry.color || !entry.stale.includes(definitionColor))
  return reflected ? undefined : entry
}
