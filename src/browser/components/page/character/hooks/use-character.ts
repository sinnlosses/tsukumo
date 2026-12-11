// キャラクター画面のロジック。
// 新しく作るダイアログ（`<CharacterCreate>`）を開いているかどうかを state で持つ。表示上の状態なので URL には持たせない。
//
// 閉じるたびに `key` を進めて作り直す。
// 下書きの掃除を `<CharacterCreate>` の内側で state を戻す形にすると、作れたと分かった瞬間に `useEffect` の中で setState を呼ぶ形になる。
//
// 開いたときと繋ぎ直したときに、パックの一覧の読み直しを送る（起動中にホームで足された・消されたパックを一覧に出すため）。
// 切れている間に送った分は捨てられるので、開いた瞬間の1回だけにせず、繋がるたびに送る。

import { useState } from "react"

import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { useSession } from "../../../../stores/session.ts"

/** 新しく作るダイアログの開閉。`key` は閉じるたびに進み、次に開いたときに下書きを空へ戻す。 */
type CharacterCreateDialogModel = {
  readonly key: number
  readonly open: boolean
  readonly onOpen: () => void
  readonly onClose: () => void
}

export type UseCharacterResult = {
  readonly create: CharacterCreateDialogModel
}

export function useCharacter(): UseCharacterResult {
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState(0)
  const dispatch = useSession((session) => session.dispatch)
  const connected = useSession((session) => session.connection === "open")

  useExternalSync(() => {
    if (connected) {
      void dispatch.characterPack.refreshList()
    }
  }, [dispatch, connected])

  return {
    create: {
      key,
      open,
      onOpen: () => {
        setOpen(true)
      },
      onClose: () => {
        setOpen(false)
        setKey((current) => current + 1)
      },
    },
  }
}
