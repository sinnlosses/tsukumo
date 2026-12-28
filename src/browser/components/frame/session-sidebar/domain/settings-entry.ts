// サイドバーの下端と畳んだ列の下端に置く、設定の入口の差し込み口。
// ボタンは設定のダイアログを持つ枠の部品で、枠どうしは import できないので、画面の登録表が渡す。

import type { ReactElement } from "react"

export type SettingsEntryForm =
  | { readonly form: "foot" }
  | { readonly form: "column"; readonly newVersion: boolean }

export type RenderSettingsEntry = (form: SettingsEntryForm) => ReactElement
