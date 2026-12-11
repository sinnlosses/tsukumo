// 設定のダイアログから覚えさせる手続きの送り口と、断られた理由の知らせ。
// 知らせはこのフックの state なので、1つのダイアログで1回だけ呼び、返した送り口を配って使う（呼ぶたびに別の知らせになる）。

import { useState } from "react"

import type { CommandRefusalReason } from "../../../../../shared/command.ts"
import type { CommandClient } from "../../../../../shared/rpc.ts"
import { useSession } from "../../../../stores/session.ts"

/** 覚えるのを断られた理由の1行。 */
export type ScreenNavSettingsSaveNotice =
  | { readonly kind: "none" }
  | { readonly kind: "shown"; readonly text: CommandRefusalReason }

/** 覚えさせる手続きを送る口。結果は知らせに畳むので、呼び手は待たない。 */
export type PreferenceSend = (call: (client: CommandClient) => Promise<unknown>) => void

type PreferenceSave = {
  readonly notice: ScreenNavSettingsSaveNotice
  readonly send: PreferenceSend
}

const NO_SAVE_NOTICE = { kind: "none" } as const satisfies ScreenNavSettingsSaveNotice

export function usePreferenceSave(): PreferenceSave {
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const [notice, setNotice] = useState<ScreenNavSettingsSaveNotice>(NO_SAVE_NOTICE)

  async function sendAndNotice(call: (client: CommandClient) => Promise<unknown>): Promise<void> {
    const result = await dispatchAwaited(call)
    switch (result.kind) {
      case "ok":
        setNotice(NO_SAVE_NOTICE)
        return
      case "invalid":
        setNotice({ kind: "shown", text: result.reason })
        return
      case "failed":
        return
    }
  }

  return {
    notice,
    send: (call) => {
      void sendAndNotice(call)
    },
  }
}
