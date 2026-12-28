// 「作業ツリーを追加」のダイアログ。対象のプロジェクトは開いた見出しで決まり、欄を埋めて送る。

import { useQuery } from "@tanstack/react-query"
import { type KeyboardEvent, type ReactElement, useId } from "react"

import type { CreationChoice } from "../../../../../shared/worktree/worktree-creation.ts"
import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { SERVER_WIDE_QUERY } from "../../../../lib/query-client.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"
import { isComposingKey } from "../../../../utils/composing-key.ts"
import { Button } from "../../../ui/button/button.tsx"
import { Select } from "../../../ui/select/select.tsx"
import { Switch } from "../../../ui/switch/switch.tsx"
import { TextField } from "../../../ui/text-field/text-field.tsx"
import { Text } from "../../../ui/text/text.tsx"
import {
  type AddWorktreeFormInput,
  choiceAt,
  creationPlaceOf,
  seriesHintOf,
  type WorktreeDraft,
} from "../domain/add-worktree-form.ts"
import { useAddWorktree } from "../hooks/use-add-worktree.ts"
import type { SessionStart } from "../hooks/use-session-start.ts"
import styles from "./worktree-dialog.module.css"
import { WorktreeDialog } from "./worktree-dialog.tsx"

type AddWorktreeDialogProps = {
  readonly projectName: string
  /** 対象のリポジトリのパス。 */
  readonly repositoryPath: string
  /** パスを画面に出す字にする。 */
  readonly pathTextOf: (path: string) => string
  readonly sessionStart: SessionStart
  readonly onCreatedOnly: (place: string) => void
  readonly onClose: () => void
}

/** 選択肢は開くたびに読み直し、欄の既定が途中で変わらないよう、開いているあいだは読み直さない。 */
export function AddWorktreeDialog(props: AddWorktreeDialogProps): ReactElement {
  const { data, isPending } = useQuery(
    rpc.worktree.creationChoices.queryOptions({
      meta: SERVER_WIDE_QUERY,
      retry: false,
      staleTime: Infinity,
      gcTime: 0,
    }),
  )
  return (
    <WorktreeDialog
      title={`${props.projectName}に作業ツリーを追加`}
      lead={props.pathTextOf(props.repositoryPath)}
      onClose={props.onClose}
    >
      {isPending && (
        <p className={styles["where"]} role="status">
          リポジトリのブランチを読んでいる…
        </p>
      )}
      {!isPending && <AddWorktreeFields {...props} choices={data} />}
    </WorktreeDialog>
  )
}

/** `choices` は読めなかったとき省く。 */
function AddWorktreeFields(
  props: AddWorktreeDialogProps & { readonly choices?: readonly CreationChoice[] },
): ReactElement {
  const choices = props.choices ?? []
  const connected = useSession((session) => session.connection === "open")
  const model = useAddWorktree({
    choices,
    repositoryPath: props.repositoryPath,
    sessionStart: props.sessionStart,
    onCreatedOnly: props.onCreatedOnly,
    onClose: props.onClose,
  })
  const { draft, reason } = model.form
  const choice = draft === "none" ? undefined : choiceAt(choices, draft.repository)
  const onEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter" && !isComposingKey(event.nativeEvent)) {
      event.preventDefault()
      model.onSubmit()
    }
  }
  return (
    <>
      <div className={styles["body"]}>
        {(draft === "none" || choice === undefined) && (
          <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
            {props.choices === undefined
              ? "リポジトリのブランチを読めなかった。閉じて開き直すと、もう一度読む"
              : "このリポジトリのブランチを読めず、作業ツリーを作れない"}
          </Text>
        )}
        {draft !== "none" && choice !== undefined && (
          <WorktreeFields
            draft={draft}
            choice={choice}
            pathTextOf={props.pathTextOf}
            onInput={model.onInput}
            onEnter={onEnter}
          />
        )}
        {reason !== "" && (
          <p className={styles["reason"]} role="alert">
            {reason}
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
          disabled={model.sending || !connected || draft === "none"}
          disclosure={{ kind: "none" }}
          title={connected ? undefined : LINK_LOST_TITLE}
          className={styles["action"]}
          onClick={model.onSubmit}
        >
          追加する
        </Button>
      </div>
    </>
  )
}

function WorktreeFields(props: {
  readonly draft: WorktreeDraft
  readonly choice: CreationChoice
  readonly pathTextOf: (path: string) => string
  readonly onInput: (input: AddWorktreeFormInput) => void
  readonly onEnter: (event: KeyboardEvent<HTMLInputElement>) => void
}): ReactElement {
  const id = useId()
  const { draft, choice, pathTextOf, onInput } = props
  return (
    <div className={styles["fields"]}>
      <FieldRow id={`${id}-name`} label="名前" hint={seriesHintOf(choice.series)}>
        <TextField
          element="input"
          id={`${id}-name`}
          className=""
          value={draft.name}
          hasAutoFocus
          onChange={(value) => {
            onInput({ kind: "name", value })
          }}
          onInputKeyDown={props.onEnter}
        />
      </FieldRow>
      <FieldRow id={`${id}-base`} label="元にするブランチ" hint="">
        <Select
          id={`${id}-base`}
          ariaLabel="元にするブランチ"
          frameClassName=""
          className=""
          value={draft.base}
          options={choice.branches.map((branch) => ({ value: branch, label: branch }))}
          disabled={false}
          onChange={(value) => {
            onInput({ kind: "base", value })
          }}
        />
      </FieldRow>
      <FieldRow id={`${id}-branch`} label="ブランチ名" hint="">
        <TextField
          element="input"
          id={`${id}-branch`}
          className=""
          value={draft.branch}
          onChange={(value) => {
            onInput({ kind: "branch", value })
          }}
          onInputKeyDown={props.onEnter}
        />
      </FieldRow>
      <p className={styles["where"]}>
        作る場所{" "}
        <code className={styles["where-path"]}>{pathTextOf(creationPlaceOf(draft, choice))}</code>
      </p>
      {choice.hasLockfile && (
        <Switch
          label="依存を入れる（pnpm install）"
          value={draft.install}
          disabled={false}
          onChange={(value) => {
            onInput({ kind: "install", value })
          }}
        />
      )}
      <Switch
        label="追加したあとにセッションを始める"
        value={draft.startSession}
        disabled={false}
        onChange={(value) => {
          onInput({ kind: "startSession", value })
        }}
      />
    </div>
  )
}

function FieldRow(props: {
  readonly id: string
  readonly label: string
  /** 空なら出さない。 */
  readonly hint: string
  readonly children: ReactElement
}): ReactElement {
  return (
    <div className={styles["field-row"]}>
      <label htmlFor={props.id} className={styles["field-label"]}>
        {props.label}
      </label>
      <span className={styles["field-control"]}>
        {props.children}
        {props.hint !== "" && <span className={styles["field-hint"]}>{props.hint}</span>}
      </span>
    </div>
  )
}
