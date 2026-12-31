// 狭い画面（760px 以下）の頭の右上の ≡ と、押すと右から出る引き出し。
// 広い画面では ≡ ごと頭を描かないので、幅を見るのは開いたまま広がったときに閉じる側だけ。
//
// 引き出しはモーダルの `<dialog>` で、閉じ方（覆い・Esc）は `<Dialog>` が持つ。
// ≡ は覆いの下になるので、開いているあいだに ≡ の位置を押すと覆いに当たって閉じる。
//
// タブの中身はサイドバーと会話の画面の部品で、この枠からは引けないので差し込み口で受ける。

import { Menu } from "lucide-react"
import { useId, type ReactElement, type ReactNode } from "react"

import { useCloseOnPhoneWidthChange } from "../../../../hooks/use-close-on-phone-width-change.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Dialog } from "../../../ui/dialog/dialog.tsx"
import { SearchIcon } from "../../../ui/icon/icon.tsx"
import { TabList } from "../../../ui/tab-list/tab-list.tsx"
import { Text } from "../../../ui/text/text.tsx"
import type { NavDrawerView } from "../hooks/use-screen-nav.ts"
import styles from "./nav-drawer.module.css"

/** 引き出しに差し込む中身。 */
export type NavDrawerSlots = {
  readonly turns: ReactNode
  readonly tasks: ReactNode
  readonly memory: ReactNode
  readonly usage: ReactNode
}

const TOGGLE_LABEL = "やり取りとタスクを開く"
const DRAWER_LABEL = "引き出し"
const NEW_SESSION_LABEL = "＋ 新しいやり取り"
const SEARCH_SESSIONS_LABEL = "すべてのセッションから探す"

/** 頭の右端に置く、引き出しを開く ≡。 */
export function NavDrawerToggle(props: { readonly drawer: NavDrawerView }): ReactElement {
  // 預け先はここで分解して受ける（`drawer.toggleRef` の形のまま `ref` に渡すと `react(refs)` が落ちる）。
  const { toggleRef, open, onOpen } = props.drawer
  return (
    <Button
      variant="outline"
      size="secondary"
      pressed="none"
      disabled={false}
      ariaLabel={TOGGLE_LABEL}
      disclosure={{ kind: "dialog", expanded: open, ref: toggleRef }}
      className={styles["nav-drawer-toggle"]}
      onClick={onOpen}
    >
      <Menu size={18} strokeWidth={1.9} aria-hidden="true" />
    </Button>
  )
}

type NavDrawerProps = {
  readonly drawer: NavDrawerView
  readonly slots: NavDrawerSlots
}

export function NavDrawer(props: NavDrawerProps): ReactElement {
  const { drawer } = props
  useCloseOnPhoneWidthChange(drawer.open, drawer.onClose)
  return (
    <Dialog
      open={drawer.open}
      ariaLabel={DRAWER_LABEL}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={drawer.onClose}
      className={styles["nav-drawer"]}
    >
      {drawer.open && <NavDrawerBody {...props} />}
    </Dialog>
  )
}

function NavDrawerBody(props: NavDrawerProps): ReactElement {
  const { drawer, slots } = props
  const idPrefix = useId()
  const tabId = (tab: string): string => `${idPrefix}-tab-${tab}`
  const panelId = `${idPrefix}-panel`

  return (
    // 開いたときのフォーカスがタブに入ると Astryx の TabList がキーボードの案内を出し、1回目の Esc を受けるので、箱に置く。
    <div className={styles["nav-drawer-frame"]} tabIndex={-1} data-autofocus>
      <div className={styles["nav-drawer-tabs"]}>
        <TabList
          label="切り替え"
          value={drawer.tab}
          tabs={drawer.tabs.map((tab) => ({
            value: tab.tab,
            label: tab.label,
            id: tabId(tab.tab),
          }))}
          panelId={panelId}
          onChange={drawer.onSelectTab}
        />
      </div>
      <div
        id={panelId}
        className={styles["nav-drawer-panel"]}
        role="tabpanel"
        aria-labelledby={tabId(drawer.tab)}
      >
        {drawer.tab === "turns" && (
          <div className={styles["nav-drawer-search"]}>
            <Button
              variant="outline"
              size="secondary"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "none" }}
              className={styles["nav-drawer-search-button"]}
              onClick={drawer.onSearchSessions}
            >
              <SearchIcon />
              <Text element="span" size="secondary" tone="ink-soft" weight="normal" className="">
                {SEARCH_SESSIONS_LABEL}
              </Text>
            </Button>
          </div>
        )}
        {slots[drawer.tab]}
      </div>
      <div className={styles["nav-drawer-foot"]}>
        <Button
          variant="outline"
          size="secondary"
          pressed="none"
          disabled={drawer.newSession.disabled}
          disclosure={{ kind: "none" }}
          title={drawer.newSession.title}
          className={styles["nav-drawer-new-session"]}
          onClick={drawer.newSession.onStart}
        >
          <Text element="span" size="secondary" tone="ink-soft" weight="normal" className="">
            {NEW_SESSION_LABEL}
          </Text>
        </Button>
      </div>
    </div>
  )
}
