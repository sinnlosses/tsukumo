// 「セッションを追加」のダイアログ。場所を「新しい作業ツリー」「セッションの無い作業ツリー」から選び、欄を埋めて送る。

import { useQuery } from "@tanstack/react-query"
import { type KeyboardEvent, type ReactElement, useId } from "react"

import type { CreationChoice } from "../../../../../shared/worktree/worktree-creation.ts"
import { LINK_LOST_TITLE } from "../../../../domain/link-lost-title.ts"
import { SERVER_WIDE_QUERY } from "../../../../lib/query-client.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession } from "../../../../stores/session.ts"
import { isComposingKey } from "../../../../utils/composing-key.ts"
import { Button } from "../../../ui/button/button.tsx"
import { RadioList } from "../../../ui/radio-list/radio-list.tsx"
import { SegmentedControl } from "../../../ui/segmented-control/segmented-control.tsx"
import { Select } from "../../../ui/select/select.tsx"
import { Switch } from "../../../ui/switch/switch.tsx"
import { TextField } from "../../../ui/text-field/text-field.tsx"
import { Text } from "../../../ui/text/text.tsx"
import {
  ADD_SESSION_SUBMIT_LABELS,
  type AddSessionFormInput,
  type AddSessionPlace,
  type AddSessionStart,
  choiceAt,
  creationPlaceOf,
  seriesHintOf,
  type WorktreeDraft,
} from "../domain/add-session-form.ts"
import type { SidebarVacantRow } from "../domain/sidebar-group.ts"
import { useAddSession } from "../hooks/use-add-session.ts"
import type { SessionStart } from "../hooks/use-session-start.ts"
import styles from "./worktree-dialog.module.css"
import { WorktreeDialog } from "./worktree-dialog.tsx"

type AddSessionDialogProps = {
  readonly start: AddSessionStart
  readonly vacants: readonly SidebarVacantRow[]
  /** パスを画面に出す字にする。 */
  readonly pathTextOf: (path: string) => string
  readonly sessionStart: SessionStart
  readonly onClose: () => void
}

/** 読めなかったときは `unreadable` で、「セッションの無い作業ツリー」だけを選べる。 */
type ChoicesReading =
  | { readonly kind: "read"; readonly choices: readonly CreationChoice[] }
  | { readonly kind: "unreadable" }

/** 選択肢は開くたびに読み直し、欄の既定が途中で変わらないよう、開いているあいだは読み直さない。 */
export function AddSessionDialog(props: AddSessionDialogProps): ReactElement {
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
      title="セッションを追加"
      lead="セッションを起こす場所を選ぶ。"
      onClose={props.onClose}
    >
      {isPending ? (
        <p className={styles["where"]} role="status">
          リポジトリのブランチを読んでいる…
        </p>
      ) : (
        <AddSessionFields
          {...props}
          reading={data === undefined ? { kind: "unreadable" } : { kind: "read", choices: data }}
        />
      )}
    </WorktreeDialog>
  )
}

function AddSessionFields(
  props: AddSessionDialogProps & { readonly reading: ChoicesReading },
): ReactElement {
  const { reading, vacants, start } = props
  const connected = useSession((session) => session.connection === "open")
  const model = useAddSession({
    choices: reading.kind === "read" ? reading.choices : [],
    vacantPaths: vacants.map(({ path }) => path),
    start,
    sessionStart: props.sessionStart,
    onClose: props.onClose,
  })
  const { form } = model
  const onEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter" && !isComposingKey(event.nativeEvent)) {
      event.preventDefault()
      model.onSubmit()
    }
  }
  return (
    <>
      <div className={styles["body"]}>
        <span className={styles["places"]}>
          <SegmentedControl
            label="場所"
            size="sm"
            fit="content"
            value={form.place}
            items={placeItems(vacants.length)}
            onChange={(place) => {
              model.onInput({ kind: "place", place })
            }}
          />
        </span>
        {form.place === "new" && (
          <NewWorktreeFields
            draft={form.draft}
            reading={reading}
            pathTextOf={props.pathTextOf}
            focusName={start.kind === "repository"}
            onInput={model.onInput}
            onEnter={onEnter}
          />
        )}
        {form.place === "vacant" && (
          <VacantChoices
            value={form.vacant}
            vacants={vacants}
            pathTextOf={props.pathTextOf}
            onChange={(path) => {
              model.onInput({ kind: "vacant", path })
            }}
          />
        )}
        {form.reason !== "" && (
          <p className={styles["reason"]} role="alert">
            {form.reason}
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
          disabled={model.sending || !connected}
          disclosure={{ kind: "none" }}
          title={connected ? undefined : LINK_LOST_TITLE}
          className={styles["action"]}
          onClick={model.onSubmit}
        >
          {ADD_SESSION_SUBMIT_LABELS[form.place]}
        </Button>
      </div>
    </>
  )
}

function placeItems(vacantCount: number): readonly {
  readonly value: AddSessionPlace
  readonly label: string
  readonly count?: number
}[] {
  return [
    { value: "new", label: "新しい作業ツリー" },
    { value: "vacant", label: "セッションの無い作業ツリー", count: vacantCount },
  ]
}

/** リポジトリを選び直すと、名前・元にするブランチ・ブランチ名・依存の印を、そのリポジトリの既定に入れ直す。 */
function NewWorktreeFields(props: {
  readonly draft: WorktreeDraft | "none"
  readonly reading: ChoicesReading
  readonly pathTextOf: (path: string) => string
  readonly focusName: boolean
  readonly onInput: (input: AddSessionFormInput) => void
  readonly onEnter: (event: KeyboardEvent<HTMLInputElement>) => void
}): ReactElement {
  const id = useId()
  const { draft, reading, pathTextOf, onInput } = props
  if (reading.kind === "unreadable") {
    return <Empty text="作れるリポジトリを読めなかった。閉じて開き直すと、もう一度読む" />
  }
  const { choices } = reading
  const choice = draft === "none" ? undefined : choiceAt(choices, draft.repository)
  if (draft === "none" || choice === undefined) {
    return <Empty text="開いているリポジトリに、作業ツリーを作れるものは無い" />
  }
  return (
    <div className={styles["fields"]}>
      <FieldRow
        id={`${id}-repository`}
        label="リポジトリ"
        hint={pathTextOf(choice.repository.path)}
      >
        <Select
          id={`${id}-repository`}
          ariaLabel="リポジトリ"
          frameClassName=""
          className=""
          value={draft.repository}
          options={choices.map(({ repository }) => ({
            value: repository.path,
            label: repository.name,
          }))}
          disabled={false}
          onChange={(path) => {
            onInput({ kind: "repository", path })
          }}
        />
      </FieldRow>
      <FieldRow id={`${id}-name`} label="名前" hint={seriesHintOf(choice.series)}>
        <TextField
          element="input"
          id={`${id}-name`}
          className=""
          value={draft.name}
          hasAutoFocus={props.focusName}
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

function VacantChoices(props: {
  readonly value: string
  readonly vacants: readonly SidebarVacantRow[]
  readonly pathTextOf: (path: string) => string
  readonly onChange: (path: string) => void
}): ReactElement {
  const { vacants, pathTextOf } = props
  return vacants.length === 0 ? (
    <Empty text="開いているリポジトリに、セッションの無い作業ツリーは無い" />
  ) : (
    <RadioList
      label="セッションの無い作業ツリー"
      value={props.value}
      items={vacants.map(({ path, name, branch }) => ({
        value: path,
        label: name,
        description: [
          pathTextOf(path),
          ...(branch === undefined ? [] : [`ブランチ ${branch}`]),
        ].join("・"),
      }))}
      disabled={false}
      onChange={props.onChange}
    />
  )
}

function Empty(props: { readonly text: string }): ReactElement {
  return (
    <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
      {props.text}
    </Text>
  )
}
