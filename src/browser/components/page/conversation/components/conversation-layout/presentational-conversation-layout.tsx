// `<ConversationLayout>` の器。
//
// 広い画面では左（立ち絵と席）・中央（メインビューと、その下端の入力欄）・右（サイドバー）の3列を、器の全面に敷いた背景の上に並べる（旗 `collapseCharacter` が立つと左を除いた2列）。
// 4領域は `data-region` でも名乗る。
// class 名は組み立てのたびにハッシュ化される（CSS Modules）ので、外から領域を指す口（画面を撮って位置と大きさを測る `node scripts/capture/capture-view.ts` や、開発者ツール）はこちらを使う。
//
// 旗 `collapseCharacter` を立てると、左の列と左の仕切りを描かず、中央・右の2列にする（雑談モード）。
// 列の幅（`--layout-left-width`）は書き換えないので、旗を外すと覚えた幅の3列に戻る。
// 印 `data-collapse-character` は旗が立つときだけ付け、仕事の画面の DOM には足さない。
// 旗 `narrowGround` を立てると、狭い画面（760px 以下）で左の列を出さない（背景の絵は旗によらず敷く。`data-narrow-ground`）。
// 印 `data-inquiry-shown` は答え待ちのカードが描かれるときだけ付け、狭い画面の行の配分を CSS が読む。差し込み口の中身と同じ描画で決まる値を受けるので、カードとずれない。
//
// 狭い画面では縦の1列に積み、サイドバーと仕切りを出さない。
// 何を隠すかは CSS の `@media` が決めるので、ここは幅を測らない。
// 残る幅が中くらいのとき（`data-conversation-tier` が `rail`）はサイドバーを柱に畳む。柱を出すか・サイドバーを重ねるかも CSS が決め、ここは開閉の印（`data-sidebar-open`）を立てるだけ。

import clsx from "clsx"
import { PanelRightClose, PanelRightOpen } from "lucide-react"
import type { ReactElement, ReactNode } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { LayoutResizer } from "../../../../ui/layout-resizer/layout-resizer.tsx"
import styles from "./conversation-layout.module.css"
import { leftPxFromRatio, sidebarPercentFromRatio } from "./domain/split.ts"
import type { UseConversationLayoutResult } from "./hooks/use-conversation-layout.ts"

type PresentationalConversationLayoutProps = UseConversationLayoutResult & {
  readonly main: ReactNode
  readonly sidebar: ReactNode
  readonly character: ReactNode
  readonly dispatch: ReactNode
  /** 左の列の上（立ち絵の上）に載せる、やり取りの列。 */
  readonly outline: ReactNode
  /** 狭い画面で顔と吹き出しと入力欄のあいだに固定する、答え待ちのカード。 */
  readonly inquiry: ReactNode
  /** `inquiry` が何かを描くか（`data-inquiry-shown`）。 */
  readonly inquiryShown: boolean
  /** 広い画面で中央の列のメインビューと入力欄のあいだに高さを取って置く、声の帯。 */
  readonly voice: ReactNode
  /** 中央の列のメインビューの区画の右に重ねる、サイドシート。狭い画面では出さない。 */
  readonly sheet: ReactNode
  /** 広い画面で中央の列のメインビューの升に重ねる、広げた地図。狭い画面では出さない。 */
  readonly map: ReactNode
  readonly rail: {
    /** 柱の、開くボタンの中に置くもの。 */
    readonly badge: ReactNode
  }
  /** 狭い画面（760px 以下）で、左の列を出さないか（雑談モード）。背景の絵は旗によらず敷く。 */
  readonly narrowGround: boolean
  /** 左の列と左の仕切りを描かず、2列にするか（雑談モード）。 */
  readonly collapseCharacter: boolean
}

/**
 * props はここだけ分解して受ける。
 * ref を持つ入れ物を `props.splitters.gridRef` の形で描画中に読むと、lint の `react(refs)` が落ちるため。
 */
export function PresentationalConversationLayout({
  splitters: { gridRef, gridStyle, left, sidebar: sidebarSplitter, onReset },
  characterRef,
  sidebarDisclosure: {
    rootRef: sideRef,
    sheetRef,
    id: sidebarId,
    open: sidebarOpen,
    onToggle: onToggleSidebar,
    toggleRef: sidebarToggleRef,
  },
  main,
  sidebar,
  character,
  outline,
  dispatch,
  inquiry,
  inquiryShown,
  voice,
  sheet,
  map,
  rail: { badge: railBadge },
  narrowGround,
  collapseCharacter,
}: PresentationalConversationLayoutProps): ReactElement {
  return (
    <div
      className={clsx(styles["layout-grid"], styles["layout-ground"])}
      ref={gridRef}
      data-narrow-ground={narrowGround}
      data-collapse-character={collapseCharacter ? "true" : undefined}
      data-inquiry-shown={inquiryShown ? "true" : undefined}
      data-sidebar-open={sidebarOpen}
      style={gridStyle}
    >
      {!collapseCharacter && (
        <>
          <section
            className={clsx(styles["layout-region"], styles["layout-bare"], styles["layout-left"])}
            ref={characterRef}
            data-region="character"
            aria-label="キャラクター"
          >
            <div className={styles["layout-outline"]}>{outline}</div>
            {character}
          </section>
          <div className={styles["layout-divider"]}>
            <LayoutResizer
              orientation="vertical"
              containerRef={gridRef}
              ariaLabel="キャラビューとメインビューの境界"
              resizes="before"
              toValue={leftPxFromRatio}
              onChange={left.onChange}
              onCommit={left.onCommit}
              onCancel={left.onCancel}
              onReset={onReset}
              className=""
            />
          </div>
        </>
      )}
      <div className={styles["layout-center"]}>
        <main
          className={clsx(styles["layout-region"], styles["layout-main"])}
          data-region="main"
          aria-label="メインビュー"
        >
          {main}
        </main>
        <div className={styles["layout-sheet"]} ref={sheetRef}>
          {sheet}
        </div>
        <div className={styles["layout-map"]}>{map}</div>
        <div className={styles["layout-inquiry"]}>{inquiry}</div>
        <div className={styles["layout-voice"]}>{voice}</div>
        <section
          className={clsx(styles["layout-region"], styles["layout-dispatch"])}
          data-region="dispatch"
          aria-label="入力欄"
        >
          {dispatch}
        </section>
      </div>
      <div className={clsx(styles["layout-divider"], styles["layout-divider-sidebar"])}>
        <LayoutResizer
          orientation="vertical"
          containerRef={gridRef}
          ariaLabel="メインビューとサイドバーの境界"
          resizes="after"
          toValue={sidebarPercentFromRatio}
          onChange={sidebarSplitter.onChange}
          onCommit={sidebarSplitter.onCommit}
          onCancel={sidebarSplitter.onCancel}
          onReset={onReset}
          className=""
        />
      </div>
      <div className={styles["layout-side"]} ref={sideRef}>
        <aside
          id={sidebarId}
          className={clsx(styles["layout-region"], styles["layout-sidebar"])}
          data-region="sidebar"
          aria-label="サイドバー"
        >
          {sidebar}
        </aside>
        <div className={styles["layout-rail"]}>
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={false}
            ariaLabel="サイドバー"
            disclosure={{
              kind: "popover",
              popup: "none",
              ref: sidebarToggleRef,
              expanded: sidebarOpen,
              controls: sidebarId,
            }}
            title={sidebarOpen ? "サイドバーを閉じる" : "サイドバーを開く"}
            className={styles["layout-rail-toggle"]}
            onClick={onToggleSidebar}
          >
            {railBadge}
            {sidebarOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
          </Button>
        </div>
      </div>
    </div>
  )
}
