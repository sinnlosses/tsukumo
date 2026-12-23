// いま出しているキャラクターパックの持ち主（`createCurrentCharacterPack`）に、パックの読み書きと雑談の記録の破棄をつなぐ。

import {
  createCharacterPack,
  deleteCharacterPack,
  editCharacterPack,
} from "../server/character-pack/adapter/character-edit.ts"
import {
  readCharacterAsset,
  type ServedCharacterAssetFile,
} from "../server/character-pack/adapter/character-pack-asset.ts"
import {
  characterChangedEvent,
  createSkippedPackWarner,
  listCharacterPacks,
} from "../server/character-pack/adapter/character-pack-list.ts"
import {
  type CharacterPack,
  readStartupCharacterPack,
} from "../server/character-pack/adapter/character-pack.ts"
import {
  createCurrentCharacterPack,
  type CurrentCharacterPack,
} from "../server/character-pack/core/current-character-pack.ts"
import { discardChatArchive } from "../server/chat/adapter/chat-archive.ts"
import { discardChatSummary } from "../server/chat/adapter/chat-summary.ts"
import {
  forgetRememberedLineFromScreen,
  type PersonaMemoryFailureReport,
} from "../server/chat/adapter/persona-memory.ts"
import type { Config } from "../server/core/config.ts"
import {
  readRememberedCharacter,
  writeRememberedCharacter,
} from "../server/session/adapter/remembered-default.ts"
import type { CharacterAssetLocation } from "../shared/character-pack/character-asset.ts"
import type { SessionEvent } from "../shared/session/session-event.ts"

/** いま出しているキャラクターパックへの窓口。持っているパックそのものは外へ出さない。 */
export type CurrentCharacter = Pick<
  CurrentCharacterPack<CharacterPack>,
  "event" | "choose" | "applyEdit" | "applyCreate" | "applyDelete"
> & {
  /** 画面から選んだパックを覚える（次の起動の初期値になる）。 */
  readonly remember: (pack: CharacterPack) => void
  /**
   * 雑談のサイドバー「覚えていること」の「編集」から1行消し、流し直す `remembered-lines-changed` を返す。
   * 一致する行が無い・書けない・そのパックが編集できないときは undefined。
   */
  readonly forgetRememberedLine: (line: string) => SessionEvent | undefined
  /**
   * `/character/<pack>/<file>` に配ってよい1件（無いパック・allowlist に無い・ディスクに無いときは undefined）。
   * 使用中以外のパックの素材も配る。
   * 突き合わせる一覧は、最後に `event` で配ったときに読んだもの。
   */
  readonly serveAsset: (
    location: CharacterAssetLocation,
    version?: string,
  ) => ServedCharacterAssetFile | undefined
}

export function createCurrentCharacter(
  config: Config,
  cwd: string,
  onPersonaFailure: PersonaMemoryFailureReport,
): CurrentCharacter {
  const warnSkipped = createSkippedPackWarner()
  const pack = createCurrentCharacterPack<CharacterPack>({
    source: config.character,
    startupPack: readStartupCharacterPack(cwd, config.character),
    listPacks: () => listCharacterPacks(cwd, undefined, warnSkipped),
    readRemembered: () => readRememberedCharacter(),
    toEvent: (current, packs) => characterChangedEvent(current, packs, cwd),
    editPack: (current, packs, edit) => editCharacterPack(current, packs, edit, cwd),
    createPack: (create, taken) => createCharacterPack(create, taken),
    deletePack: (current, packs, remove) => deleteCharacterPack(current, packs, remove),
    discardChatSummary: (name) => discardChatSummary(name),
    discardChatArchive: (name) => discardChatArchive(name),
  })

  return {
    event: pack.event,
    choose: pack.choose,
    applyEdit: pack.applyEdit,
    applyCreate: pack.applyCreate,
    applyDelete: pack.applyDelete,
    remember: (chosen) => writeRememberedCharacter(chosen.name),
    forgetRememberedLine: (line) => {
      const lines = forgetRememberedLineFromScreen(
        pack.current(),
        cwd,
        line,
        undefined,
        onPersonaFailure,
      )
      return lines === undefined ? undefined : { kind: "remembered-lines-changed", lines }
    },
    serveAsset: (location, version) =>
      readCharacterAsset(pack.current(), pack.packs(), location, version),
  }
}
