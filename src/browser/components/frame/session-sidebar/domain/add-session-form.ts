// 「セッションを追加」のダイアログの欄の値と、打鍵・選び直しの畳み込み、送る頼みの組み立て。
// 欄の値はダイアログを開いているあいだだけ持ち、閉じたら捨てる。

import type {
  CreateWorktreeRequest,
  CreationChoice,
  WorktreeSeries,
} from "../../../../../shared/worktree/worktree-creation.ts"

/** 開いた口。群の見出しの「＋」から開いたら、そのリポジトリを選んだ「新しい作業ツリー」の形にする。 */
export type AddSessionStart =
  | { readonly kind: "default" }
  | { readonly kind: "repository"; readonly path: string }

export type AddSessionPlace = "new" | "vacant"

/** 「新しい作業ツリー」の欄。`branchFollowsName` のあいだは、名前を変えるとブランチ名も合わせる。 */
export type WorktreeDraft = {
  readonly repository: string
  readonly name: string
  readonly base: string
  readonly branch: string
  readonly branchFollowsName: boolean
  readonly install: boolean
}

export type AddSessionForm = {
  readonly place: AddSessionPlace
  /** 選んだセッションの無い作業ツリーのパス。無ければ空。 */
  readonly vacant: string
  /** 作業ツリーを作れるリポジトリが無ければ `none`。 */
  readonly draft: WorktreeDraft | "none"
  /** 断られた・欄が足りない理由。空なら出さない。 */
  readonly reason: string
}

export type AddSessionFormInput =
  | { readonly kind: "place"; readonly place: AddSessionPlace }
  | { readonly kind: "vacant"; readonly path: string }
  | { readonly kind: "repository"; readonly path: string }
  | { readonly kind: "name"; readonly value: string }
  | { readonly kind: "base"; readonly value: string }
  | { readonly kind: "branch"; readonly value: string }
  | { readonly kind: "install"; readonly value: boolean }
  | { readonly kind: "reason"; readonly reason: string }

/** 欄から組んだ頼み。`incomplete` は欄が足りない。 */
export type AddSessionRequest =
  | { readonly kind: "create"; readonly request: CreateWorktreeRequest }
  | { readonly kind: "start"; readonly path: string }
  | { readonly kind: "incomplete"; readonly reason: string }

/** 場所ごとの押すボタンの語。 */
export const ADD_SESSION_SUBMIT_LABELS = {
  new: "作業ツリーを作ってセッションを始める",
  vacant: "セッションを始める",
} as const satisfies Record<AddSessionPlace, string>

/** セッションの無い作業ツリーがあればそれ、無ければ「新しい作業ツリー」を選んだ形で開く。 */
export function initialAddSessionForm(
  choices: readonly CreationChoice[],
  vacantPaths: readonly string[],
  start: AddSessionStart,
): AddSessionForm {
  const [firstChoice] = choices
  const form: AddSessionForm = {
    place: vacantPaths.length > 0 ? "vacant" : "new",
    vacant: vacantPaths[0] ?? "",
    draft: firstChoice === undefined ? "none" : defaultDraftOf(firstChoice),
    reason: "",
  }
  if (start.kind === "default") {
    return form
  }
  const chosen = choiceAt(choices, start.path)
  return chosen === undefined
    ? { ...form, place: "new", reason: "このリポジトリのブランチを読めず、作業ツリーを作れない" }
    : { ...form, place: "new", draft: defaultDraftOf(chosen) }
}

export function reduceAddSessionForm(
  form: AddSessionForm,
  input: AddSessionFormInput,
  choices: readonly CreationChoice[],
): AddSessionForm {
  switch (input.kind) {
    case "place":
      return { ...form, place: input.place, reason: "" }
    case "vacant":
      return { ...form, vacant: input.path }
    case "reason":
      return { ...form, reason: input.reason }
    case "repository": {
      const chosen = choiceAt(choices, input.path)
      return chosen === undefined ? form : { ...form, draft: defaultDraftOf(chosen) }
    }
    case "name":
    case "base":
    case "branch":
    case "install":
      return form.draft === "none" ? form : { ...form, draft: reduceDraft(form.draft, input) }
  }
}

/** 依存の印は、リポジトリに lockfile があるときだけ送る。 */
export function addSessionRequestOf(
  form: AddSessionForm,
  choices: readonly CreationChoice[],
): AddSessionRequest {
  if (form.place === "vacant") {
    return form.vacant === ""
      ? { kind: "incomplete", reason: "セッションを始める作業ツリーが無い" }
      : { kind: "start", path: form.vacant }
  }
  if (form.draft === "none") {
    return { kind: "incomplete", reason: "作業ツリーを作れるリポジトリが無い" }
  }
  const { repository, base, install } = form.draft
  const name = form.draft.name.trim()
  const branch = form.draft.branch.trim()
  if (name === "") {
    return { kind: "incomplete", reason: "名前を入れる" }
  }
  if (branch === "") {
    return { kind: "incomplete", reason: "ブランチ名を入れる" }
  }
  const hasLockfile = choiceAt(choices, repository)?.hasLockfile === true
  return {
    kind: "create",
    request: {
      repository,
      name,
      branch,
      base,
      install: install && hasLockfile,
      startSession: true,
    },
  }
}

/** `repositoryPath` のリポジトリの既定と選択肢。 */
export function choiceAt(
  choices: readonly CreationChoice[],
  repositoryPath: string,
): CreationChoice | undefined {
  return choices.find(({ repository }) => repository.path === repositoryPath)
}

/** 作る場所。置き場の親に、前後の空白を除いた名前をつなぐ。 */
export function creationPlaceOf(draft: WorktreeDraft, choice: CreationChoice): string {
  return `${choice.parent}/${draft.name.trim()}`
}

/** 既定の名前を決めた並びの添え字。並びが無ければ空。 */
export function seriesHintOf(series?: WorktreeSeries): string {
  if (series === undefined) {
    return ""
  }
  const { base, min, max } = series
  const range = min === max ? String(min) : `${String(min)}〜${String(max)}`
  return `今ある ${base}-${range} の次`
}

function defaultDraftOf(choice: CreationChoice): WorktreeDraft {
  return {
    repository: choice.repository.path,
    name: choice.name,
    base: choice.branches[0] ?? "",
    branch: choice.name,
    branchFollowsName: true,
    install: true,
  }
}

function reduceDraft(
  draft: WorktreeDraft,
  input: Extract<AddSessionFormInput, { readonly kind: "name" | "base" | "branch" | "install" }>,
): WorktreeDraft {
  switch (input.kind) {
    case "name":
      return {
        ...draft,
        name: input.value,
        ...(draft.branchFollowsName && { branch: input.value.trim() }),
      }
    case "base":
      return { ...draft, base: input.value }
    case "branch":
      return { ...draft, branch: input.value, branchFollowsName: false }
    case "install":
      return { ...draft, install: input.value }
  }
}
