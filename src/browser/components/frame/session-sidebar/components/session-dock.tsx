// セッションのドック。並べると会話の画面が狭くなりすぎる窓と、サイドバーを畳んだときに左端へ置き、セッションごとの顔をプロジェクトごとに縦に並べる。
// 顔を押すとその件を選ぶ。上の開くボタンは、畳んだ列ならサイドバーを並べ直し、ほかは全体を会話の画面の上に重ねて開く。

import clsx from "clsx"
import type { ReactElement } from "react"
import { isDefined } from "remeda"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { SessionSlot } from "../../../../../shared/session/session-slot.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import { roomName } from "../../../../domain/room.ts"
import { shownSlotOf, useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"
import { PlusIcon } from "../../../ui/icon/icon.tsx"
import { Menu, type MenuItem, type MenuSection } from "../../../ui/menu/menu.tsx"
import { RowButton } from "../../../ui/row-button/row-button.tsx"
import { isAttention } from "../domain/attention.ts"
import { ROW_STANDINGS, rowStandingOf } from "../domain/row-standing.ts"
import { sessionFaceViewOf, worktreeNameOf } from "../domain/session-row-view.ts"
import type { RenderSettingsEntry } from "../domain/settings-entry.ts"
import { headingLabelOf, overviewsInRowOrder, type SidebarGroup } from "../domain/sidebar-group.ts"
import { useNewVersion } from "../hooks/use-new-version.ts"
import type { SessionSelection } from "../hooks/use-session-selection.ts"
import styles from "./session-dock.module.css"
import { SessionFace } from "./session-face/session-face.tsx"
import toneStyles from "./session-row/room-tone.module.css"
import { SidebarToggle } from "./sidebar-toggle.tsx"
import { startPlaceActionsOf } from "./start-place-action.ts"

const ADD_LABEL = "セッションを追加"

export function SessionDock(props: {
  /** 概況が届いたか。届くまでは顔も「＋」も描かない。 */
  readonly arrived: boolean
  /** 画面の行の並びの群。 */
  readonly groups: readonly SidebarGroup[]
  /** サイドバーの全体を重ねて開いているか。 */
  readonly open: boolean
  /** 並べられる幅で畳んだ列か。 */
  readonly collapsed: boolean
  readonly renderSettingsEntry: RenderSettingsEntry
  readonly onSelect: SessionSelection
  /** 作業ツリーのパスを受けて、セッションを始める。 */
  readonly onStart: (path: string) => void
  /** 「プロジェクトを開く」のダイアログを開く。 */
  readonly onOpenProject: () => void
}): ReactElement {
  const connected = useSession((session) => session.connection === "open")
  const shownSlot = useSessionOverview((state) => shownSlotOf(state.shown))
  const newVersion = useNewVersion()
  return (
    <aside className={styles["session-dock"]} aria-label="セッション">
      <div className={styles["dock-head"]}>
        <SidebarToggle
          label="セッションの一覧を開く"
          awaiting={0}
          {...(props.collapsed ? {} : { drawerOpen: props.open })}
        />
      </div>
      {/* 届くまでも段は置き、下端の入口を列の下に留める。 */}
      <div className={styles["dock-body"]}>
        {props.arrived && (
          <>
            {props.groups
              .map((group) => ({ group, overviews: overviewsInRowOrder([group]) }))
              .filter(({ overviews }) => overviews.length > 0)
              .map(({ group, overviews }) => (
                <ul
                  key={group.key}
                  className={styles["dock-faces"]}
                  aria-label={headingLabelOf(group.heading)}
                >
                  {overviews.map((overview) => (
                    <li key={overview.slot}>
                      <DockFace
                        overview={overview}
                        project={headingLabelOf(group.heading)}
                        selected={overview.slot === shownSlot}
                        onSelect={props.onSelect}
                      />
                    </li>
                  ))}
                </ul>
              ))}
            {/* `Menu` の className は開いた面に付くので、ボタンの枠は外の要素で描く。 */}
            <div className={styles["add-session"]}>
              <Menu
                triggerLabel={ADD_LABEL}
                disabled={false}
                className=""
                icon={<PlusIcon />}
                size="sm"
                items={addItemsOf(props.groups, {
                  disabled: !connected,
                  onStart: props.onStart,
                  onOpenProject: props.onOpenProject,
                })}
              />
            </div>
          </>
        )}
      </div>
      {/* 重ねた全体は列を覆い、入口はその下端にある。 */}
      {!props.open && (
        <div className={styles["dock-foot"]}>
          {props.renderSettingsEntry({ form: "column", newVersion })}
        </div>
      )}
    </aside>
  )
}

/** プロジェクトごとの始める場所の組と、「プロジェクトを開く…」の行。 */
function addItemsOf(
  groups: readonly SidebarGroup[],
  options: {
    readonly disabled: boolean
    readonly onStart: (path: string) => void
    readonly onOpenProject: () => void
  },
): readonly (MenuItem | MenuSection)[] {
  const sections = groups.flatMap((group): readonly MenuSection[] =>
    group.heading.kind === "repository"
      ? [
          {
            kind: "section",
            key: group.key,
            title: group.heading.name,
            items: startPlaceActionsOf(group.places, options),
          },
        ]
      : [],
  )
  return [
    ...sections,
    {
      kind: "item",
      key: "open-project",
      label: "プロジェクトを開く…",
      tone: "default",
      disabled: false,
      separatorBefore: sections.length > 0,
      onSelect: options.onOpenProject,
    },
  ]
}

function DockFace(props: {
  readonly overview: SessionOverview
  /** プロジェクトの分からない件には無い。 */
  readonly project?: string
  readonly selected: boolean
  readonly onSelect: SessionSelection
}): ReactElement {
  const { slot, cwd } = props.overview
  const standing = useSessionOverview((state) =>
    rowStandingOf(props.overview, state.seenCompletions),
  )
  const name = `${numberedRoomName(slot)}・${ROW_STANDINGS[standing].status.label}`
  const place = [props.project, worktreeNameOf(cwd)].filter(isDefined).join(" / ")
  return (
    <RowButton
      hover="self"
      className={styles["dock-face"]}
      pressed={props.selected}
      ariaLabel={name}
      title={`${name}\n${place}`}
      onClick={() => {
        props.onSelect({ slot, arrival: "composer" })
      }}
    >
      <span className={styles["dock-portrait"]}>
        <SessionFace {...sessionFaceViewOf(props.overview, standing)} />
        {isAttention(standing) && (
          <span
            className={clsx(toneStyles["room-tone"], styles["dock-mark"])}
            data-status={standing}
            aria-hidden="true"
          >
            {ROOM_STATUS_MARKS[standing].mark}
          </span>
        )}
      </span>
    </RowButton>
  )
}

/** 部屋の名前が尽きた番号は番号そのものを名乗るので、2度書かない。 */
function numberedRoomName(slot: SessionSlot): string {
  const [number, name] = [String(slot), roomName(slot)]
  return name === number ? number : `${number} ${name}`
}
