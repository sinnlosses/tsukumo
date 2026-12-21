// 部屋の追加のダイアログの欄の値と、打鍵・選び直しの畳み込み、送る要求の組み立て。
// 欄の値はダイアログを開いているあいだだけ持ち、閉じたら捨てる。

import type { AddRoomStart } from "./hub-dialog.ts"
import type { HubOperationRequest } from "./hub-operation.ts"
import type { HubAddRoomChoices } from "./hub-snapshot.ts"

export type AddRoomPlace = "new" | "worktree" | "directory"

type CreationChoice = HubAddRoomChoices["creations"][number]

/** 「新しい作業ツリー」の欄。`branchFollowsName` のあいだは名前を変えるとブランチ名も合わせる。 */
export type AddRoomCreation = {
  readonly repository: string
  readonly name: string
  readonly base: string
  readonly branch: string
  readonly branchFollowsName: boolean
  readonly install: boolean
}

export type AddRoomForm = {
  readonly place: AddRoomPlace
  /** 選んだ部屋の無い作業ツリーのパス。無ければ空。 */
  readonly worktree: string
  readonly directory: string
  /** 作業ツリーを作れるリポジトリが無ければ `none`。 */
  readonly creation: AddRoomCreation | "none"
  /** 断られた・欄が足りない理由。空なら出さない。 */
  readonly reason: string
}

export type AddRoomFormInput =
  | { readonly kind: "place"; readonly place: AddRoomPlace }
  | { readonly kind: "worktree"; readonly path: string }
  | { readonly kind: "directory"; readonly value: string }
  | { readonly kind: "repository"; readonly path: string }
  | { readonly kind: "name"; readonly value: string }
  | { readonly kind: "base"; readonly value: string }
  | { readonly kind: "branch"; readonly value: string }
  | { readonly kind: "install"; readonly value: boolean }
  | { readonly kind: "reason"; readonly reason: string }

/** 場所ごとの押すボタンの語。 */
export const ADD_ROOM_SUBMIT_LABELS = {
  new: "作業ツリーを作って部屋を起こす",
  worktree: "部屋を起こす",
  directory: "部屋を起こす",
} as const satisfies Record<AddRoomPlace, string>

/**
 * 部屋の無い作業ツリーがあればそれ、無くて作業ツリーを作れるリポジトリがあれば「新しい作業ツリー」、どちらも無ければ「ほかのディレクトリ」を選んだ形で開く。
 * 群の見出しの「＋」から開いたら、そのリポジトリを選んだ「新しい作業ツリー」の形にする。
 */
export function initialAddRoomForm(choices: HubAddRoomChoices, start: AddRoomStart): AddRoomForm {
  const [firstCreation] = choices.creations
  const base: AddRoomForm = {
    place:
      choices.worktrees.length > 0 ? "worktree" : firstCreation === undefined ? "directory" : "new",
    worktree: choices.worktrees[0]?.path ?? "",
    directory: "",
    creation: firstCreation === undefined ? "none" : creationDefaults(firstCreation),
    reason: "",
  }
  if (start.kind === "default") {
    return base
  }
  const chosen = choices.creations.find(({ repository }) => repository.path === start.path)
  return chosen === undefined
    ? { ...base, place: "new", reason: "このリポジトリのブランチを読めず、作業ツリーを作れない" }
    : { ...base, place: "new", creation: creationDefaults(chosen) }
}

export function reduceAddRoomForm(
  form: AddRoomForm,
  input: AddRoomFormInput,
  choices: HubAddRoomChoices,
): AddRoomForm {
  switch (input.kind) {
    case "place":
      return { ...form, place: input.place, reason: "" }
    case "worktree":
      return { ...form, worktree: input.path }
    case "directory":
      return { ...form, directory: input.value }
    case "reason":
      return { ...form, reason: input.reason }
    case "repository": {
      const chosen = choices.creations.find(({ repository }) => repository.path === input.path)
      return chosen === undefined ? form : { ...form, creation: creationDefaults(chosen) }
    }
    default:
      return form.creation === "none"
        ? form
        : { ...form, creation: reduceCreation(form.creation, input) }
  }
}

/** 送る要求か、欄が足りない理由。依存の印はリポジトリに lockfile があるときだけ送る。 */
export function addRoomRequestOf(
  form: AddRoomForm,
  choices: HubAddRoomChoices,
):
  | { readonly kind: "request"; readonly request: HubOperationRequest }
  | { readonly kind: "reason"; readonly reason: string } {
  switch (form.place) {
    case "new": {
      if (form.creation === "none") {
        return { kind: "reason", reason: "作業ツリーを作れるリポジトリが無い" }
      }
      const name = form.creation.name.trim()
      const branch = form.creation.branch.trim()
      if (name === "") {
        return { kind: "reason", reason: "名前を入れる" }
      }
      if (branch === "") {
        return { kind: "reason", reason: "ブランチ名を入れる" }
      }
      const { repository, base, install } = form.creation
      return {
        kind: "request",
        request: {
          route: "create-worktree",
          body: {
            repository,
            name,
            branch,
            base,
            install: install && creationChoiceOf(form.creation, choices)?.hasLockfile === true,
          },
        },
      }
    }
    case "worktree":
      return form.worktree === ""
        ? { kind: "reason", reason: "起こす作業ツリーが無い" }
        : {
            kind: "request",
            request: { route: "add-room", body: { place: "worktree", path: form.worktree } },
          }
    case "directory": {
      const path = form.directory.trim()
      return path === ""
        ? { kind: "reason", reason: "パスを入れる" }
        : { kind: "request", request: { route: "add-room", body: { place: "directory", path } } }
    }
  }
}

/** 欄が選んでいるリポジトリの選択肢。選択肢が読み直しで消えていれば無い。 */
export function creationChoiceOf(
  creation: AddRoomCreation,
  choices: HubAddRoomChoices,
): CreationChoice | undefined {
  return choices.creations.find(({ repository }) => repository.path === creation.repository)
}

/** 作る場所。置き場の親（`~` にした字）に名前の trim をつなぐ。 */
export function creationPlaceOf(creation: AddRoomCreation, choice: CreationChoice): string {
  return `${choice.parent}/${creation.name.trim()}`
}

function creationDefaults(choice: CreationChoice): AddRoomCreation {
  return {
    repository: choice.repository.path,
    name: choice.name,
    base: choice.branches[0] ?? "",
    branch: choice.name,
    branchFollowsName: true,
    install: true,
  }
}

function reduceCreation(
  creation: AddRoomCreation,
  input: Extract<AddRoomFormInput, { readonly kind: "name" | "base" | "branch" | "install" }>,
): AddRoomCreation {
  switch (input.kind) {
    case "name":
      return {
        ...creation,
        name: input.value,
        ...(creation.branchFollowsName && { branch: input.value.trim() }),
      }
    case "base":
      return { ...creation, base: input.value }
    case "branch":
      return { ...creation, branch: input.value, branchFollowsName: false }
    case "install":
      return { ...creation, install: input.value }
  }
}
