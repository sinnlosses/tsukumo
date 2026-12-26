// 画面のナビの帯の器だけ。フックも算出も持たず、受け取った値と呼び先をそのまま置く。
// 狭い画面では帯が2段になり、1段目は広い画面と同じ名乗り・門・歯車、2段目は頭（`<PhoneHead>`）で、頭の右端の ≡ から引き出し（`<NavDrawer>`）が出る。
// 頭は狭い画面でだけ描く（`headSource` が無いとき描かない）。1段目の並べ方は CSS の `@media` が決める。
//
// `data-screen` でいま出している画面を名乗るのは、狭い画面で会話の画面だけページの組み方が変わるため（`page-base.css` の `@media`）。
//
// 広い帯には、どの画面でもいまの作業の札とモデル・effort・許可モードを置かない。
// 会話の画面では、札の役はメインビューの進み具合のプログレスバー（`WorkStrip`）、3つの操作子はサイドバーの下端の帯（中くらいのビューポート幅では柱）が持つ。
// 会話以外の画面は依頼を送らないので操作子は要らず、作業の状態は戻り先の門の点の色が知らせる。
// 引き出しはどの画面でも同じ中身（切り替えのタブと「＋ 新しいやり取り」）を持つ（狭い画面ではサイドバーとメインビューが同時に見えないため）。いまの作業は頭の2段目が持つ。
//
// 引き出しは `<nav>` の中に置く（いまの作業の一覧が「帯の外側を押した」かを `ref` の中かで見るため）。

import type { ReactElement, ReactNode } from "react"

import { NavDrawer, NavDrawerToggle, type NavDrawerSlots } from "./components/nav-drawer.tsx"
import { PhoneHead } from "./components/phone-head.tsx"
import { ScreenNavCharacterPicker } from "./components/screen-nav-character-picker.tsx"
import { ScreenNavGate } from "./components/screen-nav-gate.tsx"
import { ScreenNavSessionTag } from "./components/screen-nav-session-tag.tsx"
import { ScreenNavSettingsGear } from "./components/screen-nav-settings-dialog.tsx"
import { SessionSwitcher } from "./components/session-switcher.tsx"
import type { ScreenNavView } from "./hooks/use-screen-nav.ts"
import styles from "./screen-nav.module.css"

type PresentationalScreenNavProps = ScreenNavView & {
  readonly slots: NavDrawerSlots
  /** 帯の左端に置く、セッションのサイドバーを開くボタン。 */
  readonly sidebarOpener?: ReactNode
  /** 狭い画面の頭で ≡ の左に置く、進み具合のプログレスバー。 */
  readonly workStrip?: ReactNode
  /** 狭い画面の頭で ≡ の左に置く使用量のカード。 */
  readonly usageCard?: ReactNode
}

/**
 * props はここだけ分解して受ける（`ref` を `props.ref` の形で描画中に読むと `react(refs)` が落ちるため）。
 *
 * ここが持つのは帯の並びだけで、引き出しの並びは {@link NavDrawer} の側にある。
 */
export function PresentationalScreenNav({
  current,
  parts,
  switcher,
  drawer,
  headSource,
  ref,
  slots,
  sidebarOpener,
  workStrip,
  usageCard,
}: PresentationalScreenNavProps): ReactElement {
  const modeGates = parts.gates.filter((gate) => gate.screen === "conversation")
  const screenGates = parts.gates.filter((gate) => gate.screen !== "conversation")
  return (
    <>
      <nav className={styles["screen-nav"]} aria-label="画面" data-screen={current} ref={ref}>
        <div className={styles["screen-nav-sidebar"]}>{sidebarOpener}</div>
        <div className={styles["screen-nav-identity"]}>
          <ScreenNavCharacterPicker picker={parts.character} sessionTag={parts.sessionTag} />
          <ScreenNavSessionTag tag={parts.sessionTag} placement="screen-nav" />
        </div>
        <div className={styles["screen-nav-gates"]}>
          {modeGates.map((gate) => (
            <ScreenNavGate key={gate.label} gate={gate} />
          ))}
          <span className={styles["screen-nav-divider"]} aria-hidden="true" />
          {screenGates.map((gate) => (
            <ScreenNavGate key={gate.label} gate={gate} />
          ))}
        </div>
        <ScreenNavSettingsGear gear={parts.settings} />
        {headSource !== undefined && (
          <PhoneHead
            source={headSource}
            drawerToggle={<NavDrawerToggle drawer={drawer} />}
            workStrip={workStrip}
            usageCard={usageCard}
          />
        )}
        <NavDrawer drawer={drawer} slots={slots} />
        <SessionSwitcher switcher={switcher} character={parts.character.face} />
      </nav>
    </>
  )
}
