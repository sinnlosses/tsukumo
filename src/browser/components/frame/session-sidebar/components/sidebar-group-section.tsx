// サイドバーのリポジトリの群1つ。見出しと、セッション・保存から戻すセッション・セッションの無い作業ツリー・作っている作業ツリー・レーンの行を並べる。

import { clsx } from "clsx"
import type { ReactElement } from "react"

import type { SessionRestoration } from "../../../../../shared/session/session-restoration.ts"
import type { WorktreeCreation } from "../../../../../shared/worktree/worktree-creation.ts"
import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { useSession } from "../../../../stores/session.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Collapsible } from "../../../ui/collapsible/collapsible.tsx"
import { BranchIcon, PlusIcon } from "../../../ui/icon/icon.tsx"
import { Menu, type MenuSection } from "../../../ui/menu/menu.tsx"
import { SmallIconButton } from "../../../ui/small-icon-button/small-icon-button.tsx"
import { VisuallyHidden } from "../../../ui/visually-hidden/visually-hidden.tsx"
import { creationRowViewOf } from "../domain/creation-row-view.ts"
import { restorationRowViewOf } from "../domain/restoration-row-view.ts"
import { worktreeNameOf } from "../domain/session-row-view.ts"
import {
  headingLabelOf,
  type SidebarGroup,
  type SidebarGroupRow,
  type SidebarSessionRow,
  type SidebarVacantRow,
} from "../domain/sidebar-group.ts"
import { useProjectRemoval } from "../hooks/use-project-removal.ts"
import type { SessionStart } from "../hooks/use-session-start.ts"
import { useCreationDismissal } from "../hooks/use-worktree.ts"
import { RowMenu, SlotRow } from "./session-row/session-row.tsx"
import styles from "./sidebar-group-section.module.css"
import { startPlaceActionsOf } from "./start-place-action.ts"
import { worktreeMenuOf } from "./worktree-menu.ts"

/** 空いた作業ツリーの「始める」の DOM の id。 */
export function vacantStartId(path: string): string {
  return `vacant-start:${path}`
}

type SidebarGroupSectionProps = {
  readonly group: SidebarGroup
  /** 作業ツリーのパスから、行に出す様子の字を引く（空なら出さない）。 */
  readonly worktreeStateOf: (path?: string) => string
  readonly sessionStart: SessionStart
  /** 「空き n」を開いているか。 */
  readonly vacantsOpen: boolean
  readonly onVacantsOpenChange: (open: boolean) => void
  /** プロジェクトの名前とパスを受けて、作業ツリーを作るダイアログを開く。 */
  readonly onAddWorktree: (project: { readonly name: string; readonly path: string }) => void
  /** 作業ツリーのパスを受けて、消すダイアログを開く。 */
  readonly onRemoveWorktree: (path: string) => void
  readonly renderSession: (row: SidebarSessionRow) => ReactElement
}

export function SidebarGroupSection(props: SidebarGroupSectionProps): ReactElement {
  const { heading, sessionCount, rows, vacants, places } = props.group
  const { starting, start } = props.sessionStart
  // 空いた作業ツリーの行が見えている場所の理由は、その行の下に出る。
  const visibleRows = props.vacantsOpen ? [...rows, ...vacants] : rows
  const startNotice =
    starting.kind === "refused" &&
    places.some(({ path }) => path === starting.path) &&
    !visibleRows.some((row) => row.kind === "vacant" && row.path === starting.path)
      ? starting.notice
      : ""
  const label = headingLabelOf(heading)
  const connected = useSession((session) => session.connection === "open")
  const removal = useProjectRemoval()
  // 保存から戻す途中の件も、サーバは外せない理由にする。
  const occupying = rows.filter(({ kind }) => kind === "session" || kind === "restoration").length
  return (
    <section className={styles["group"]} aria-label={label}>
      {label !== undefined && (
        <div
          className={styles["group-head"]}
          title={heading.kind === "repository" ? heading.path : undefined}
        >
          <h2 className={styles["group-title"]}>
            <span className={styles["group-name"]}>{label}</span>
            <span className={styles["group-count"]}>セッション {sessionCount}</span>
          </h2>
          {heading.kind === "repository" && (
            <span className={styles["group-tools"]}>
              <span className={styles["group-extra-tools"]}>
                <SmallIconButton
                  label={`${heading.name}に作業ツリーを追加`}
                  tooltip="作業ツリーを追加"
                  onClick={() => {
                    props.onAddWorktree(heading)
                  }}
                >
                  <BranchIcon />
                </SmallIconButton>
                <Menu
                  triggerLabel={`${heading.name}の操作`}
                  disabled={false}
                  className=""
                  size="sm"
                  items={[
                    {
                      kind: "item",
                      key: "remove-project",
                      label: "一覧から外す",
                      note:
                        occupying === 0 ? "ファイルは消えない" : `セッションが ${occupying} 件ある`,
                      tone: "default",
                      disabled: !connected || occupying > 0,
                      separatorBefore: false,
                      onSelect: () => {
                        removal.remove(heading.path)
                      },
                    },
                  ]}
                />
              </span>
              <Menu
                triggerLabel={`${heading.name}にセッションを追加`}
                disabled={false}
                className=""
                icon={<PlusIcon />}
                size="sm"
                items={[
                  {
                    kind: "section",
                    key: "start-places",
                    title: "セッションを始める場所",
                    items: startPlaceActionsOf(places, { disabled: !connected, onStart: start }),
                  },
                ]}
              />
            </span>
          )}
        </div>
      )}
      {startNotice !== "" && (
        <p className={styles["row-notice"]} role="alert">
          {startNotice}
        </p>
      )}
      {removal.notice !== "" && (
        <p className={styles["row-notice"]} role="alert">
          {removal.notice}
        </p>
      )}
      <ol className={styles["group-rows"]}>
        {rows.map((row) => (
          <li key={row.key}>
            <GroupRow {...props} row={row} />
          </li>
        ))}
      </ol>
      {vacants.length > 0 && (
        <div className={styles["vacant-fold"]}>
          <Collapsible
            isOpen={props.vacantsOpen}
            onOpenChange={props.onVacantsOpenChange}
            textSize="label"
            trigger={
              <>
                <span aria-hidden="true">空き {vacants.length}</span>
                <VisuallyHidden element="span">
                  {`${label ?? ""}のセッションの無い作業ツリー ${String(vacants.length)}件`}
                </VisuallyHidden>
              </>
            }
          >
            <ol className={clsx(styles["group-rows"], styles["vacant-rows"])}>
              {vacants.map((row) => (
                <li key={row.key}>
                  <GroupRow {...props} row={row} />
                </li>
              ))}
            </ol>
          </Collapsible>
        </div>
      )}
    </section>
  )
}

function GroupRow(
  props: Omit<SidebarGroupSectionProps, "group" | "onAddWorktree"> & {
    readonly row: SidebarGroupRow
  },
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
          id={vacantStartId(path)}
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
