// セッションのドック。並べると会話の画面が狭くなりすぎる窓と、サイドバーを畳んだときに左端へ置き、セッションごとの顔をプロジェクトごとに縦に並べる。
// 顔を押すとその件を選ぶ。上の開くボタンは、畳んだ列ならサイドバーを並べ直し、ほかは全体を会話の画面の上に重ねて開く。

import type { ReactElement } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { ROOM_STATUS_MARKS } from "../../../../domain/room-status-mark.ts"
import { roomName } from "../../../../domain/room.ts"
import { shownSlotOf, useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSession } from "../../../../stores/session.ts"
import { PlusIcon } from "../../../ui/icon/icon.tsx"
import { Menu, type MenuItem, type MenuSection } from "../../../ui/menu/menu.tsx"
import { RowButton } from "../../../ui/row-button/row-button.tsx"
import { CharacterFace } from "../../character-face.tsx"
import { sessionFaceViewOf } from "../domain/session-row-view.ts"
import type { RenderSettingsEntry } from "../domain/settings-entry.ts"
import { headingLabelOf, overviewsInRowOrder, type SidebarGroup } from "../domain/sidebar-group.ts"
import { useNewVersion } from "../hooks/use-new-version.ts"
import type { SessionSelection } from "../hooks/use-session-selection.ts"
import styles from "./session-dock.module.css"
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
  readonly selected: boolean
  readonly onSelect: SessionSelection
}): ReactElement {
  const { slot } = props.overview
  const view = sessionFaceViewOf(props.overview, { selected: props.selected })
  const name = roomName(slot)
  const awaiting = view.status === "awaiting-answer"
  return (
    <RowButton
      hover="self"
      className={styles["dock-face"]}
      pressed={view.opened}
      ariaLabel={awaiting ? `${name}（${ROOM_STATUS_MARKS["awaiting-answer"].label}）` : name}
      title={name}
      onClick={() => {
        props.onSelect({ slot, arrival: "composer" })
      }}
    >
      <CharacterFace url={view.face.url} alt={view.face.alt} className={styles["face-image"]} />
      <span className={styles["face-number"]} aria-hidden="true">
        {view.number}
      </span>
      {awaiting && <span className={styles["awaiting-dot"]} aria-hidden="true" />}
    </RowButton>
  )
}
