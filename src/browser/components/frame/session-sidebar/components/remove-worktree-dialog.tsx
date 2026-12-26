// 作業ツリーを消す前の検査の表と、消したあとの知らせのダイアログ。初めのフォーカスは「キャンセル」。

import type { ReactElement } from "react"

import { Button } from "../../../ui/button/button.tsx"
import { worktreeNameOf } from "../domain/session-row-view.ts"
import { removalViewOf } from "../domain/worktree-removal.ts"
import { useWorktreeRemoval } from "../hooks/use-worktree-removal.ts"
import { WorktreeCheckTable } from "./worktree-check-table.tsx"
import styles from "./worktree-dialog.module.css"
import { WorktreeDialog } from "./worktree-dialog.tsx"

export function RemoveWorktreeDialog(props: {
  readonly path: string
  /** 画面に出すパス。 */
  readonly pathText: string
  readonly onClose: () => void
}): ReactElement {
  const { path } = props
  const { stage, onRemove, onClose } = useWorktreeRemoval(path, props)
  const { checks, alert, notice, submit } = removalViewOf(stage)
  const { inspection } = submit
  const name = worktreeNameOf(path)
  const removed = stage.kind === "removed"
  return (
    <WorktreeDialog
      title={removed ? `作業ツリー ${name} を消した` : `作業ツリー ${name} を削除`}
      lead={props.pathText}
      onClose={onClose}
    >
      <div className={styles["body"]}>
        {checks.length > 0 && <WorktreeCheckTable checks={checks} />}
        {alert !== undefined && (
          <p className={styles["alert"]} role="alert">
            {alert}
          </p>
        )}
        {notice !== undefined && (
          <p className={styles["notice"]} role="status">
            {notice}
          </p>
        )}
      </div>
      <div className={styles["actions"]}>
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={stage.kind === "removing"}
          disclosure={{ kind: "none" }}
          hasAutoFocus={true}
          className={styles["action"]}
          onClick={onClose}
        >
          {removed ? "閉じる" : "キャンセル"}
        </Button>
        {!removed && (
          <Button
            variant="destructive"
            size="secondary"
            pressed="none"
            disabled={inspection === undefined}
            disclosure={{ kind: "none" }}
            className={styles["action"]}
            onClick={() => {
              if (inspection !== undefined) {
                onRemove(inspection)
              }
            }}
          >
            {submit.label}
          </Button>
        )}
      </div>
    </WorktreeDialog>
  )
}
