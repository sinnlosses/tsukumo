// レポートで選んだ語を「読みにくい語」として登録する・外す口。レポートは手続きを知らず、会話ページが実装を渡す。

import { createContext } from "react"

import type { UserPlainWordSpelling } from "../../../shared/report/user-plain-word-spelling.ts"

/** 登録の結果。`refused` の `reason` は帯にそのまま出す定型文。 */
export type UserWordRegistration =
  | { readonly kind: "registered" }
  | { readonly kind: "duplicate" }
  | { readonly kind: "refused"; readonly reason: string }

/** 外した結果。`refused` の `reason` は帯にそのまま出す定型文。 */
export type UserWordUnregistration =
  | { readonly kind: "unregistered" }
  | { readonly kind: "absent" }
  | { readonly kind: "refused"; readonly reason: string }

export type UserWordPort = {
  /** 保存先にある語。届く前は空。帯の口を「登録」と「外す」のどちらにするかを決める。 */
  readonly registered: ReadonlySet<string>
  readonly register: (word: UserPlainWordSpelling) => Promise<UserWordRegistration>
  readonly unregister: (word: UserPlainWordSpelling) => Promise<UserWordUnregistration>
}

/** 口が渡されていない描画は `none`。「読みにくい語」のボタンを出さない。 */
export type UserWordPortSlot =
  | { readonly kind: "none" }
  | { readonly kind: "open"; readonly port: UserWordPort }

export const UserWordPortContext = createContext<UserWordPortSlot>({ kind: "none" })
