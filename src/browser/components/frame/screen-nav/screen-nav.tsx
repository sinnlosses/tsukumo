// 画面のナビの帯の入口。全画面の最上部の1本の帯から、画面どうしを行き来する。
// 帯は会話の画面だけのものではないので、`<ConversationLayout>` の中ではなく `<Layout>` に置く。
//
// 狭い画面の引き出しに入る中身のうち、サイドバーと会話の画面の部品は `<Layout>` から差し込み口（`drawer`）で受ける。
// 狭い画面の頭に置く進み具合のプログレスバーも、会話の画面の部品なので差し込み口（`workStrip`）で受ける。
// 狭い画面の頭に置く使用量のカードも、サイドバーの部品なので差し込み口（`usageCard`）で受ける。
// 左端のセッションのサイドバーを開くボタンも、ほかの枠の部品なので差し込み口（`sidebarOpener`）で受ける。

import type { ReactElement, ReactNode } from "react"

import type { NavDrawerSlots } from "./components/nav-drawer.tsx"
import { useScreenNav } from "./hooks/use-screen-nav.ts"
import { PresentationalScreenNav } from "./presentational-screen-nav.tsx"

export function ScreenNav(props: {
  readonly drawer: NavDrawerSlots
  /** 帯の左端に置く、セッションのサイドバーを開くボタン。 */
  readonly sidebarOpener?: ReactNode
  /** 無いときは、仕事の会話の画面の頭に ≡ だけを出す。 */
  readonly workStrip?: ReactNode
  /** 狭い画面の頭で ≡ の左に置く使用量のカード。 */
  readonly usageCard?: ReactNode
}): ReactElement {
  return (
    <PresentationalScreenNav
      {...useScreenNav()}
      slots={props.drawer}
      sidebarOpener={props.sidebarOpener}
      workStrip={props.workStrip}
      usageCard={props.usageCard}
    />
  )
}
