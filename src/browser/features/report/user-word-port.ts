// レポートで選んだ語を「読みにくい語」として登録する口。レポートは手続きを知らず、会話ページが実装を渡す。

import { createContext } from "react"

import type { UserPlainWordSpelling } from "../../../shared/report/user-plain-word-spelling.ts"

/** 登録の結果。`refused` の `reason` は帯にそのまま出す定型文。 */
export type UserWordRegistration =
  | { readonly kind: "registered" }
  | { readonly kind: "duplicate" }
  | { readonly kind: "refused"; readonly reason: string }

export type UserWordPort = {
  readonly register: (word: UserPlainWordSpelling) => Promise<UserWordRegistration>
}

/** 口が渡されていない描画は `none`。「読みにくい語」のボタンを出さない。 */
export type UserWordPortSlot =
  | { readonly kind: "none" }
  | { readonly kind: "open"; readonly port: UserWordPort }

export const UserWordPortContext = createContext<UserWordPortSlot>({ kind: "none" })
