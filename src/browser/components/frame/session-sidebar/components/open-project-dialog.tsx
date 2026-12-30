// 「プロジェクトを開く」のダイアログ。最近のプロジェクトか場所の入力で、git のリポジトリを一覧に加える。

import { useQuery } from "@tanstack/react-query"
import { type KeyboardEvent, type ReactElement, useId } from "react"

import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { SERVER_WIDE_QUERY } from "../../../../lib/query-client.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"
import { isComposingKey } from "../../../../utils/composing-key.ts"
import { Button } from "../../../ui/button/button.tsx"
import { TextField } from "../../../ui/text-field/text-field.tsx"
import { useOpenProject } from "../hooks/use-open-project.ts"
import styles from "./worktree-dialog.module.css"
import { WorktreeDialog } from "./worktree-dialog.tsx"

export function OpenProjectDialog(props: {
  readonly pathTextOf: (path: string) => string
  /** 加えた本体の作業ツリーのパスを受ける。 */
  readonly onAdded: (path: string) => void
  readonly onClose: () => void
}): ReactElement {
  const connected = useSession((session) => session.connection === "open")
  const pathId = useId()
  const focusPath = (): void => {
    document.getElementById(pathId)?.focus()
  }
  const recent = useQuery(
    rpc.worktree.recentProjects.queryOptions({
      meta: SERVER_WIDE_QUERY,
      retry: false,
      gcTime: 0,
    }),
  ).data
  const model = useOpenProject({
    onAdded: props.onAdded,
    onRefused: focusPath,
    onChosen: focusPath,
  })
  const unavailable = !connected || model.sending
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter" && !isComposingKey(event.nativeEvent)) {
      event.preventDefault()
      if (!unavailable) {
        model.onSubmit()
      }
    }
  }
  return (
    <WorktreeDialog
      title="プロジェクトを開く"
      lead="一覧にプロジェクトを加える。セッションはまだ始めない。"
      onClose={props.onClose}
    >
      <div className={styles["body"]}>
        {recent !== undefined && recent.length > 0 && (
          <div className={styles["recent"]} role="group" aria-label="最近のプロジェクト">
            {recent.map((project) => (
              <Button
                key={project.path}
                variant="outline"
                size="secondary"
                pressed="none"
                disabled={false}
                disclosure={{ kind: "none" }}
                className={styles["recent-project"]}
                onClick={() => {
                  model.onPathChange(project.path)
                  focusPath()
                }}
              >
                <span>{project.name}</span>{" "}
                <span className={styles["recent-path"]}>{props.pathTextOf(project.path)}</span>
              </Button>
            ))}
          </div>
        )}
        <div className={styles["field-row"]}>
          <label className={styles["field-label"]} htmlFor={pathId}>
            場所
          </label>
          <span className={styles["field-control"]}>
            <TextField
              element="input"
              id={pathId}
              className=""
              value={model.path}
              placeholder="~/work/…"
              hasAutoFocus={true}
              onChange={model.onPathChange}
              onInputKeyDown={onKeyDown}
            />
            <Button
              variant="secondary"
              size="secondary"
              pressed="none"
              disabled={!connected || model.choosing}
              disclosure={{ kind: "none" }}
              title={connected ? undefined : LINK_LOST_TITLE}
              className={styles["action"]}
              onClick={model.onChooseFolder}
            >
              フォルダを選ぶ…
            </Button>
            <span className={styles["field-hint"]}>
              git のリポジトリのフォルダ。上の候補を選ぶとここに入る。
            </span>
          </span>
        </div>
        {model.reason !== "" && (
          <p className={styles["reason"]} role="alert">
            {model.reason}
          </p>
        )}
      </div>
      <div className={styles["actions"]}>
        <span className={styles["actions-note"]}>Esc で閉じる</span>
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={false}
          disclosure={{ kind: "none" }}
          className={styles["action"]}
          onClick={props.onClose}
        >
          キャンセル
        </Button>
        <Button
          variant="primary"
          size="secondary"
          pressed="none"
          disabled={unavailable}
          disclosure={{ kind: "none" }}
          title={connected ? undefined : LINK_LOST_TITLE}
          className={styles["action"]}
          onClick={model.onSubmit}
        >
          開く
        </Button>
      </div>
    </WorktreeDialog>
  )
}
