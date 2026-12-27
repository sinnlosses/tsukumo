// サイドバーのリポジトリの群1つ。見出しと、セッション・保存から戻すセッション・セッションの無い作業ツリー・作っている作業ツリー・レーンの行を並べる。

import type { ReactElement } from "react"

import type { SessionRestoration } from "../../../../../shared/session/session-restoration.ts"
import type { WorktreeCreation } from "../../../../../shared/worktree/worktree-creation.ts"
import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useSession } from "../../../../stores/session.ts"
import { Button } from "../../../ui/button/button.tsx"
import { PlusIcon } from "../../../ui/icon/icon.tsx"
import type { MenuSection } from "../../../ui/menu/menu.tsx"
import { SmallIconButton } from "../../../ui/small-icon-button/small-icon-button.tsx"
import { creationRowViewOf } from "../domain/creation-row-view.ts"
import { restorationRowViewOf } from "../domain/restoration-row-view.ts"
import { worktreeNameOf } from "../domain/session-row-view.ts"
import type {
  SidebarGroup,
  SidebarGroupHeading,
  SidebarGroupRow,
  SidebarSessionRow,
  SidebarVacantRow,
} from "../domain/sidebar-group.ts"
import type { SessionStart } from "../hooks/use-session-start.ts"
import { useCreationDismissal } from "../hooks/use-worktree.ts"
import { RowMenu, SlotRow } from "./session-row/session-row.tsx"
import styles from "./sidebar-group-section.module.css"
import { worktreeMenuOf } from "./worktree-menu.ts"

const ELSEWHERE_LABEL = "ほかのディレクトリ"

type SidebarGroupSectionProps = {
  readonly group: SidebarGroup
  /** 作業ツリーのパスから、行に出す様子の字を引く（空なら出さない）。 */
  readonly worktreeStateOf: (path?: string) => string
  readonly sessionStart: SessionStart
  /** リポジトリのパスを受けて、作業ツリーを作るダイアログを開く。 */
  readonly onAdd: (repositoryPath: string) => void
  /** 作業ツリーのパスを受けて、消すダイアログを開く。 */
  readonly onRemoveWorktree: (path: string) => void
  readonly renderSession: (row: SidebarSessionRow) => ReactElement
}

export function SidebarGroupSection(props: SidebarGroupSectionProps): ReactElement {
  const { heading, sessionCount, rows } = props.group
  const label = headingLabelOf(heading)
  return (
    <section className={styles["group"]} aria-label={label}>
      {label !== undefined && (
        <h2
          className={styles["group-head"]}
          title={heading.kind === "repository" ? heading.path : undefined}
        >
          <span className={styles["group-name"]}>{label}</span>
          <span className={styles["group-count"]}>セッション {sessionCount}</span>
          {heading.kind === "repository" && (
            <span className={styles["group-add"]}>
              <SmallIconButton
                label={`${heading.name}に作業ツリーを作る`}
                tooltip="このリポジトリに作業ツリーを作る"
                onClick={() => {
                  props.onAdd(heading.path)
                }}
              >
                <PlusIcon />
              </SmallIconButton>
            </span>
          )}
        </h2>
      )}
      <ol className={styles["group-rows"]}>
        {rows.map((row) => (
          <li key={row.key}>
            <GroupRow {...props} row={row} />
          </li>
        ))}
      </ol>
    </section>
  )
}

function headingLabelOf(heading: SidebarGroupHeading): string | undefined {
  switch (heading.kind) {
    case "repository":
      return heading.name
    case "elsewhere":
      return ELSEWHERE_LABEL
    case "none":
      return undefined
  }
}

function GroupRow(
  props: Omit<SidebarGroupSectionProps, "group" | "onAdd"> & { readonly row: SidebarGroupRow },
): ReactElement {
  const { row } = props
  switch (row.kind) {
    case "session":
      return props.renderSession(row)
    case "restoration":
      return <RestorationRow restoration={row.restoration} />
    case "vacant":
      return (
        <VacantRow
          row={row}
          worktreeState={props.worktreeStateOf(row.path)}
          sessionStart={props.sessionStart}
          onRemove={props.onRemoveWorktree}
        />
      )
    case "creation":
      return <CreationRow creation={row.creation} />
    case "lane":
      return <LaneRow row={row} />
  }
}

/**
 * 枠の無い行に、破線の丸の印・作業ツリー名・「セッションなし」とブランチ・様子・「始める」を並べる。断られた理由は行の下に出す。
 * ⋯ は、消せる作業ツリーだけが持つ。
 */
function VacantRow(props: {
  readonly row: SidebarVacantRow
  readonly worktreeState: string
  readonly sessionStart: SessionStart
  readonly onRemove: (path: string) => void
}): ReactElement {
  const { path, name, branch } = props.row
  const { starting, start } = props.sessionStart
  const connected = useSession((session) => session.connection === "open")
  const menu = worktreeMenuOf(props.row, {
    row: "vacant",
    disabled: !connected,
    onRemove: props.onRemove,
  })
  return (
    <>
      <div className={styles["vacant-row"]} data-menu-host={menu.length > 0} title={path}>
        <span className={styles["vacant-mark"]} aria-hidden="true" />
        <span className={styles["vacant-text"]}>
          <span className={styles["vacant-name"]}>{name}</span>
          <span className={styles["vacant-note"]}>
            {["セッションなし", ...(branch === undefined ? [] : [branch])].join("・")}
          </span>
          {props.worktreeState !== "" && (
            <span className={styles["vacant-state"]}>{props.worktreeState}</span>
          )}
        </span>
        <Button
          variant="ghost"
          size="label"
          pressed="none"
          disabled={!connected || starting.kind === "sending"}
          disclosure={{ kind: "none" }}
          ariaLabel={`${name}でセッションを始める`}
          title={connected ? "この作業ツリーでセッションを始める" : LINK_LOST_TITLE}
          className={styles["vacant-start"]}
          onClick={() => {
            start(path)
          }}
        >
          始める
        </Button>
        <RowMenu label={`${name}の操作`} sections={menu} busy={false} />
      </div>
      {starting.kind === "refused" && starting.path === path && (
        <p className={styles["row-notice"]} role="alert">
          {starting.notice}
        </p>
      )}
    </>
  )
}

/** 「行を消す」は失敗の行だけが持つ。 */
function CreationRow(props: { readonly creation: WorktreeCreation }): ReactElement {
  const { place, name } = props.creation
  const dismiss = useCreationDismissal()
  const { status, label, note } = creationRowViewOf(props.creation)
  return (
    <SlotRow
      name={name}
      status={status}
      label={label}
      note={note}
      cwd={place}
      busy={false}
      menu={
        status === "failed"
          ? dismissalMenuOf("作れなかった作業ツリー", {
              disabled: false,
              onDismiss: () => {
                dismiss(place)
              },
            })
          : []
      }
    />
  )
}

/** 「行を消す」は失敗の行だけが持つ。断られた・届かなかったときは、行が残るのでもう一度押せる。 */
function RestorationRow(props: { readonly restoration: SessionRestoration }): ReactElement {
  const { slot, cwd } = props.restoration
  const dispatchAwaited = useSession((session) => session.dispatchAwaited)
  const connected = useSession((session) => session.connection === "open")
  const { status, label, note } = restorationRowViewOf(props.restoration)
  return (
    <SlotRow
      name={worktreeNameOf(cwd)}
      status={status}
      label={label}
      note={note}
      cwd={cwd}
      busy={false}
      menu={
        status === "failed"
          ? dismissalMenuOf(`戻せなかったセッション ${String(slot)}`, {
              disabled: !connected,
              onDismiss: () => {
                void dispatchAwaited((client) =>
                  client.sessionRegistry.dismissRestoration({ slot }),
                )
              },
            })
          : []
      }
    />
  )
}

function dismissalMenuOf(
  title: string,
  { disabled, onDismiss }: { readonly disabled: boolean; readonly onDismiss: () => void },
): readonly MenuSection[] {
  return [
    {
      kind: "section",
      key: "dismissal",
      title,
      items: [
        { key: "dismiss", label: "行を消す", tone: "default", disabled, onSelect: onDismiss },
      ],
    },
  ]
}

/** 持ち主が tw の作業ツリー。操作を持たない。 */
function LaneRow(props: {
  readonly row: Extract<SidebarGroupRow, { readonly kind: "lane" }>
}): ReactElement {
  const { path, name, task, leftover } = props.row
  return (
    <div className={styles["lane-row"]} title={path}>
      ↳ <span className={styles["lane-task"]}>{task}</span>{" "}
      <span className={styles["lane-note"]}>
        {[name, ...(leftover ? ["解放待ち"] : []), "tw が管理"].join("・")}
      </span>
    </div>
  )
}
