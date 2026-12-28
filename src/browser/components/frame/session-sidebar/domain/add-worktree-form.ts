// 「作業ツリーを追加」のダイアログの欄の値と、打鍵の畳み込み、送る頼みの組み立て。
// 欄の値はダイアログを開いているあいだだけ持ち、閉じたら捨てる。

import type {
  CreateWorktreeRequest,
  CreationChoice,
  WorktreeSeries,
} from "../../../../../shared/worktree/worktree-creation.ts"

/** 欄。`branchFollowsName` のあいだは、名前を変えるとブランチ名も合わせる。 */
export type WorktreeDraft = {
  readonly repository: string
  readonly name: string
  readonly base: string
  readonly branch: string
  readonly branchFollowsName: boolean
  readonly install: boolean
  readonly startSession: boolean
}

export type AddWorktreeForm = {
  /** 対象のリポジトリのブランチを読めなければ `none`。 */
  readonly draft: WorktreeDraft | "none"
  /** 断られた・欄が足りない理由。空なら出さない。 */
  readonly reason: string
}

export type AddWorktreeFormInput =
  | { readonly kind: "name"; readonly value: string }
  | { readonly kind: "base"; readonly value: string }
  | { readonly kind: "branch"; readonly value: string }
  | { readonly kind: "install"; readonly value: boolean }
  | { readonly kind: "startSession"; readonly value: boolean }
  | { readonly kind: "reason"; readonly reason: string }

/** 欄から組んだ頼み。`incomplete` は欄が足りない。 */
export type AddWorktreeRequest =
  | { readonly kind: "create"; readonly request: CreateWorktreeRequest }
  | { readonly kind: "incomplete"; readonly reason: string }

export function initialAddWorktreeForm(
  choices: readonly CreationChoice[],
  repositoryPath: string,
): AddWorktreeForm {
  const chosen = choiceAt(choices, repositoryPath)
  return chosen === undefined
    ? { draft: "none", reason: "" }
    : { draft: defaultDraftOf(chosen), reason: "" }
}

export function reduceAddWorktreeForm(
  form: AddWorktreeForm,
  input: AddWorktreeFormInput,
): AddWorktreeForm {
  if (input.kind === "reason") {
    return { ...form, reason: input.reason }
  }
  return form.draft === "none" ? form : { ...form, draft: reduceDraft(form.draft, input) }
}

/** 依存の印は、リポジトリに lockfile があるときだけ送る。 */
export function addWorktreeRequestOf(
  form: AddWorktreeForm,
  choices: readonly CreationChoice[],
): AddWorktreeRequest {
  if (form.draft === "none") {
    return { kind: "incomplete", reason: "このリポジトリには作業ツリーを作れない" }
  }
  const { repository, base, install, startSession } = form.draft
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
      startSession,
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
    startSession: true,
  }
}

function reduceDraft(
  draft: WorktreeDraft,
  input: Exclude<AddWorktreeFormInput, { readonly kind: "reason" }>,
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
    case "startSession":
      return { ...draft, startSession: input.value }
  }
}
