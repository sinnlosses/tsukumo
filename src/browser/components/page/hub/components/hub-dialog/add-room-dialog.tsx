// 部屋の追加のダイアログ。場所を「新しい作業ツリー」「部屋の無い作業ツリー」「ほかのディレクトリ」から選び、欄を埋めて送る。

import { type KeyboardEvent, type ReactElement, useId } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { Dialog } from "../../../../ui/dialog/dialog.tsx"
import { RadioList } from "../../../../ui/radio-list/radio-list.tsx"
import { SegmentedControl } from "../../../../ui/segmented-control/segmented-control.tsx"
import { Select } from "../../../../ui/select/select.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Switch } from "../../../../ui/switch/switch.tsx"
import { TextField } from "../../../../ui/text-field/text-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import {
  ADD_ROOM_SUBMIT_LABELS,
  type AddRoomCreation,
  type AddRoomFormInput,
  type AddRoomPlace,
  creationChoiceOf,
  creationPlaceOf,
} from "../../domain/add-room-form.ts"
import type { AddRoomStart } from "../../domain/hub-dialog.ts"
import type { HubAddRoomChoices } from "../../domain/hub-snapshot.ts"
import { useAddRoom } from "../../hooks/use-add-room.ts"
import styles from "./hub-dialog.module.css"

const TITLE = "部屋を追加"

export function AddRoomDialog(props: {
  readonly choices: HubAddRoomChoices
  readonly start: AddRoomStart
  readonly onClose: () => void
  readonly onAccepted: () => Promise<void>
}): ReactElement {
  const { choices } = props
  const model = useAddRoom(choices, props.start, props)
  const { form } = model
  const onEnter = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault()
      model.onSubmit()
    }
  }
  return (
    <Dialog
      open={true}
      ariaLabel={TITLE}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={props.onClose}
      className={styles["hub-dialog"]}
    >
      <Surface tone="surface" space="none" radius="lg" shadow="none" className={styles["surface"]}>
        <div className={styles.head}>
          <Text element="h2" size="heading" tone="inherit" weight="semibold" className="">
            {TITLE}
          </Text>
          <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
            部屋を起こす場所を選ぶ。
          </Text>
        </div>
        <div className={styles.body}>
          <span className={styles.places}>
            <SegmentedControl
              label="場所"
              size="sm"
              fit="content"
              value={form.place}
              items={placeItems(choices.worktrees.length)}
              onChange={(place) => {
                model.onInput({ kind: "place", place })
              }}
            />
          </span>
          {form.place === "new" && (
            <NewWorktreeFields
              creation={form.creation}
              choices={choices}
              focusName={props.start.kind === "repository"}
              onInput={model.onInput}
              onEnter={onEnter}
            />
          )}
          {form.place === "worktree" && (
            <WorktreeChoices
              value={form.worktree}
              choices={choices}
              onChange={(path) => {
                model.onInput({ kind: "worktree", path })
              }}
            />
          )}
          {form.place === "directory" && (
            <DirectoryField
              value={form.directory}
              onChange={(value) => {
                model.onInput({ kind: "directory", value })
              }}
              onEnter={onEnter}
            />
          )}
          {form.reason !== "" && (
            <p className={styles.reason} role="alert">
              {form.reason}
            </p>
          )}
        </div>
        <div className={styles.actions}>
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
            disabled={model.sending}
            disclosure={{ kind: "none" }}
            className={styles["action"]}
            onClick={model.onSubmit}
          >
            {ADD_ROOM_SUBMIT_LABELS[form.place]}
          </Button>
        </div>
      </Surface>
    </Dialog>
  )
}

function placeItems(worktreeCount: number): readonly {
  readonly value: AddRoomPlace
  readonly label: string
  readonly count?: number
}[] {
  return [
    { value: "new", label: "新しい作業ツリー" },
    { value: "worktree", label: "部屋の無い作業ツリー", count: worktreeCount },
    { value: "directory", label: "ほかのディレクトリ" },
  ]
}

/** 欄は名札と入力の2列。リポジトリを選び直すと、名前・元にするブランチ・ブランチ名・依存の印を、そのリポジトリの既定に入れ直す。 */
function NewWorktreeFields(props: {
  readonly creation: AddRoomCreation | "none"
  readonly choices: HubAddRoomChoices
  readonly focusName: boolean
  readonly onInput: (input: AddRoomFormInput) => void
  readonly onEnter: (event: KeyboardEvent<HTMLInputElement>) => void
}): ReactElement {
  const id = useId()
  const { creation, onInput } = props
  const choice = creation === "none" ? undefined : creationChoiceOf(creation, props.choices)
  if (creation === "none" || choice === undefined) {
    return <Empty text="並べているリポジトリに、作業ツリーを作れるリポジトリは無い" />
  }
  return (
    <div className={styles.fields}>
      <FieldRow id={`${id}-repository`} label="リポジトリ" hint={choice.repository.path}>
        <Select
          id={`${id}-repository`}
          ariaLabel="リポジトリ"
          frameClassName={styles["field-select"]}
          className=""
          value={creation.repository}
          options={props.choices.creations.map(({ repository }) => ({
            value: repository.path,
            label: repository.name,
          }))}
          disabled={false}
          onChange={(path) => {
            onInput({ kind: "repository", path })
          }}
        />
      </FieldRow>
      <FieldRow id={`${id}-name`} label="名前" hint={choice.hint}>
        <TextField
          element="input"
          id={`${id}-name`}
          className=""
          value={creation.name}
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
          frameClassName={styles["field-select"]}
          className=""
          value={creation.base}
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
          value={creation.branch}
          onChange={(value) => {
            onInput({ kind: "branch", value })
          }}
          onInputKeyDown={props.onEnter}
        />
      </FieldRow>
      <p className={styles.where}>
        作る場所 <code className={styles["where-path"]}>{creationPlaceOf(creation, choice)}</code>
      </p>
      {choice.hasLockfile && (
        <Switch
          label="依存を入れる（pnpm install）"
          value={creation.install}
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

function WorktreeChoices(props: {
  readonly value: string
  readonly choices: HubAddRoomChoices
  readonly onChange: (path: string) => void
}): ReactElement {
  const { worktrees } = props.choices
  return worktrees.length === 0 ? (
    <Empty text="並べているリポジトリに、部屋の無い作業ツリーは無い" />
  ) : (
    <RadioList
      label="部屋の無い作業ツリー"
      value={props.value}
      items={worktrees.map((worktree) => ({
        value: worktree.path,
        label: worktree.name,
        description: worktree.detail,
      }))}
      disabled={false}
      onChange={props.onChange}
    />
  )
}

function DirectoryField(props: {
  readonly value: string
  readonly onChange: (value: string) => void
  readonly onEnter: (event: KeyboardEvent<HTMLInputElement>) => void
}): ReactElement {
  const id = useId()
  return (
    <div className={styles.directory}>
      <label htmlFor={id} className={styles["field-label"]}>
        パス（絶対パスか ~/ で始まるパス）
      </label>
      <TextField
        element="input"
        id={id}
        className=""
        value={props.value}
        onChange={props.onChange}
        onInputKeyDown={props.onEnter}
      />
    </div>
  )
}

function Empty(props: { readonly text: string }): ReactElement {
  return (
    <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
      {props.text}
    </Text>
  )
}
