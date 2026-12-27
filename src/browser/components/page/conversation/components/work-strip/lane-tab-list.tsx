// レーンのある依頼のピルの上段。レーンのタブと、レーンが1本のときの題と、「ほか」を並べる。

import type { ReactElement, Ref } from "react"

import type { LaneTaskId } from "../../../../../../shared/session/lane.ts"
import { LANE_STATUS_LOOK } from "../../../../../domain/lane-view.ts"
import { useTabStopGroup } from "../../../../../domain/use-tab-stop-group.ts"
import { Text } from "../../../../ui/text/text.tsx"
import { MAIN_ROW_ID } from "./domain/lane-section.ts"
import { type LaneTab, sendOrderOf } from "./domain/lane-tab.ts"
import type { StripFace } from "./domain/strip-face.ts"
import { useLaneTabFit } from "./hooks/use-lane-tab-fit.ts"
import { useLostTabFocus } from "./hooks/use-lost-tab-focus.ts"
import type { WorkStripLanePick } from "./hooks/use-work-strip.ts"
import { LaneMark, OtherMark } from "./lane-mark.tsx"
import { LaneMoreFace } from "./lane-more-face.tsx"
import { LanePickMenu } from "./lane-pick-menu.tsx"
import styles from "./work-strip.module.css"

/** タブと「ほか」の間（px）。幅の計算と CSS の両方が読む。 */
const TAB_GAP = { popover: 4, "bottom-sheet": 2 } as const

/** 長いタスク ID を縮めても残す末尾の字数。 */
const ID_TAIL_CHARS = 5

/** タブの DOM の id。`panel` はタブが替える下段の DOM の id で、並びの番号は持ち越したレーンの番号がずれるので使わない。 */
export function laneTabIdOf(panel: string, taskId: LaneTaskId): string {
  return `${panel}-${encodeURIComponent(taskId)}`
}

export function LaneTabList(props: {
  readonly face: Extract<StripFace["tabs"], { readonly kind: "lanes" }>
  readonly pick: Extract<WorkStripLanePick, { readonly kind: "lanes" }>
  readonly panelId: string
  readonly presentation: "popover" | "bottom-sheet"
}): ReactElement {
  const { face, pick, panelId, presentation } = props
  const { tabs, soleTitle } = face
  const gap = TAB_GAP[presentation]
  const compact = presentation === "bottom-sheet"
  const { rowRef, rulerRef, fit } = useLaneTabFit(tabs, gap)
  const shown = tabs.filter((tab) => fit.shown.includes(tab.taskId))
  const selected = tabs.find((tab) => tab.selected)
  const pickTab = (tab: LaneTab): void => {
    if (!tab.selected) {
      pick.onPickTab(tab.taskId)
    }
  }
  const shownTabIds = shown.map((tab) => laneTabIdOf(panelId, tab.taskId))
  const selectedTabId = selected === undefined ? undefined : laneTabIdOf(panelId, selected.taskId)
  const group = useTabStopGroup({
    keys: shownTabIds,
    ...(selectedTabId === undefined ? {} : { chosen: selectedTabId }),
    axis: "horizontal",
    onMove: (key) => {
      const tab = shown.find((candidate) => laneTabIdOf(panelId, candidate.taskId) === key)
      if (tab !== undefined) {
        pickTab(tab)
      }
    },
  })
  const lostFocus = useLostTabFocus(shownTabIds, selectedTabId)
  return (
    <div
      ref={rowRef}
      className={styles["work-strip-lane-tabs"]}
      onFocus={lostFocus.onFocus}
      onBlur={lostFocus.onBlur}
      style={{ "--lane-tab-between": `${String(gap)}px` }}
    >
      <div
        role="tablist"
        aria-label="レーン"
        className={styles["work-strip-lane-tab-list"]}
        onKeyDown={group.onKeyDown}
        onFocus={group.onFocus}
        onBlur={group.onBlur}
      >
        {shown.map((tab) => {
          const id = laneTabIdOf(panelId, tab.taskId)
          return (
            <LaneTabBox key={tab.taskId} tab={tab}>
              <button
                type="button"
                role="tab"
                id={id}
                tabIndex={group.tabIndexOf(id)}
                aria-selected={tab.selected}
                aria-controls={panelId}
                aria-label={tab.label}
                title={`${tab.taskId} ${tab.title}`}
                data-selected={tab.selected}
                className={styles["work-strip-lane-tab"]}
                onClick={() => {
                  pickTab(tab)
                }}
              >
                <LaneTabFace tab={tab} />
              </button>
            </LaneTabBox>
          )
        })}
      </div>
      {soleTitle !== "" && (
        <Text
          element="span"
          size="secondary"
          tone="ink-soft"
          weight="inherit"
          className={styles["work-strip-lane-sole-title"]}
        >
          {soleTitle}
        </Text>
      )}
      {fit.more !== "none" && (
        <LanePickMenu
          pick={pick}
          hidden={tabs.filter((tab) => !shown.includes(tab))}
          form={fit.more}
          presentation={presentation}
        />
      )}
      <div aria-hidden="true" className={styles["work-strip-lane-ruler-clip"]}>
        <LaneTabRuler rulerRef={rulerRef} tabs={tabs} compact={compact} />
      </div>
    </div>
  )
}

/** 幅を測るための、全部のタブと「ほか」の2つの形の見えない並び。子の順は `useLaneTabFit` が読む。 */
function LaneTabRuler(props: {
  readonly rulerRef: Ref<HTMLDivElement>
  readonly tabs: readonly LaneTab[]
  readonly compact: boolean
}): ReactElement {
  const { tabs, compact } = props
  const order = sendOrderOf(tabs)
  return (
    <div ref={props.rulerRef} className={styles["work-strip-lane-ruler"]}>
      {tabs.map((tab) => (
        <LaneTabBox key={tab.taskId} tab={tab}>
          <span className={styles["work-strip-lane-tab"]} data-selected={tab.selected}>
            <LaneTabFace tab={tab} />
          </span>
        </LaneTabBox>
      ))}
      {/* 隠す本数で「ほか」の幅は増減するので、隠しうる形を全部重ねて、いちばん広い幅で測る。 */}
      <span className={styles["work-strip-lane-more"]}>
        <span className={styles["work-strip-lane-ruler-stack"]}>
          {order.map((last, index) => (
            <LaneMoreFace
              key={last.taskId}
              hidden={tabs.filter((tab) => order.slice(0, index + 1).includes(tab))}
              form="counts"
              compact={compact}
            />
          ))}
        </span>
      </span>
      <span className={styles["work-strip-lane-more"]}>
        <LaneMoreFace hidden={order} form="plain" compact={compact} />
      </span>
    </div>
  )
}

/** 「メイン」のタブは、レーンのタブとの区切りと1つの箱にする。 */
function LaneTabBox(props: {
  readonly tab: LaneTab
  readonly children: ReactElement
}): ReactElement {
  if (props.tab.taskId !== MAIN_ROW_ID) {
    return props.children
  }
  return (
    <span className={styles["work-strip-lane-tab-main"]}>
      {props.children}
      <span aria-hidden="true" className={styles["work-strip-lane-tab-divider"]} />
    </span>
  )
}

function LaneTabFace(props: { readonly tab: LaneTab }): ReactElement {
  const { tab } = props
  const head = tab.taskId.slice(0, -ID_TAIL_CHARS)
  return (
    <>
      {tab.selected ? (
        <LaneMark mark={LANE_STATUS_LOOK[tab.status].mark} />
      ) : (
        <OtherMark mark={tab.mark} />
      )}
      <span className={styles["work-strip-lane-tab-id"]}>
        {head !== "" && <span className={styles["work-strip-lane-tab-id-head"]}>{head}</span>}
        <span className={styles["work-strip-lane-tab-id-tail"]}>
          {tab.taskId.slice(-ID_TAIL_CHARS)}
        </span>
      </span>
      {tab.position !== "" && (
        <span className={styles["work-strip-lane-tab-position"]}>{tab.position}</span>
      )}
    </>
  )
}
