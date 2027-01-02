// Beads（`bd`）を起こす関数。`bd` を起こすのはここだけ（検査の「子プロセスを起こしてよい箇所」の許可はこのファイル）。
// 起こすのは読むだけの `bd list`・`bd show`・`bd where`・`bd vc status` で、ネットワークにも出ない。
//
// `bd list --json` には作成者（owner）なども入るが、境界で落とす（`BeadsIssue` の欄だけを運ぶ）。
// 本文（description・acceptance_criteria・notes）と `external_ref` はタスクのモーダルの詳細が使うので運ぶ（会話内容ではないが、ログには出さない）。
// 本文を読むのはタスク板が出す課題だけ（全件の本文は出力の上限 `MAX_OUTPUT_BYTES` に届く大きさになる）。
//
// 例外を投げない。`.beads` が無い・`bd` が無いときも `failed`。

import { execFile } from "node:child_process"
import { createHash } from "node:crypto"

import { unique } from "remeda"
import { z } from "zod"

import {
  TASK_DIFFICULTIES,
  TASK_IMPORTANCES,
  TASK_LOOPABLES,
  TASK_URGENCIES,
} from "../../../../shared/repository/task-summary.ts"
import { nonBlankString } from "../../../../shared/utils/non-blank-string.ts"
import { parseJson } from "../../../../shared/utils/parse-json.ts"
import { createServerClock } from "../../../adapter/local-time.ts"
import { GIT_TIMEOUT_MS, MAX_OUTPUT_BYTES } from "../git.ts"
import { createBeadsIssueMemory } from "./beads-issue-memory.ts"
import type {
  BeadsIssue,
  BeadsIssuesByIdReader,
  BeadsIssuesReader,
  BeadsOutcome,
  BeadsStampKey,
} from "./beads-port.ts"

/** タスク板に残す、閉じた課題の件数。 */
export const CLOSED_TASK_DISPLAY_LIMIT = 10

/**
 * 閉じたものも含めて全件を読む。
 * 同じ `.beads` を見るセッションの間と、一覧と成果の間で、同じ印の読みを1回で済ませる（`createBeadsIssueMemory`）。
 * `cwd` はどの作業ツリーでもよい（`bd` が本体の作業ツリーの `.beads` を見つける）。
 */
export const readBeadsIssues: BeadsIssuesReader = createBeadsIssueMemory({
  listIssues: createAllBeadsIssuesLister(),
  now: createServerClock(),
})

/**
 * ID を指して本文つきで読む（`--brief` を付けない）。呼ぶのは日記の振り返りを受けたときだけで、覚えない。
 * ID が空なら `bd` を起こさない。
 */
export const readBeadsIssuesById: BeadsIssuesByIdReader = (cwd, ids) =>
  ids.length === 0
    ? Promise.resolve({ kind: "issues", issues: [] })
    : listBeadsIssues(cwd, ["--all", "-n", "0", "--id", ids.join(",")])

/** 受付が登録した課題を照合する手掛かり。 */
export type BeadsIntakeQuery = {
  /** 依頼の文の逐語（metadata `intake_request`）。 */
  readonly request: string
  /** 作業先の登録簿の名前（metadata `work_repo`）。 */
  readonly workRepo?: string
  /** 依頼を受け取った時刻。 */
  readonly receivedAtEpochMilliseconds: number
}

/**
 * `home` に、この依頼から登録された課題があるか。読めないときは無いとする。
 * 依頼の文は `bd` の引数に渡さず、出力と突き合わせる。
 */
export function findBeadsIntakeIssue(home: string, query: BeadsIntakeQuery): Promise<boolean> {
  // `--created-after` は指定の時刻ちょうどを含まないので、秒未満を落として1秒引く。
  const after = (Math.floor(query.receivedAtEpochMilliseconds / 1000) - 1) * 1000
  return new Promise((resolve) => {
    execFile(
      "bd",
      [
        "list",
        "--json",
        "--flat",
        "--all",
        "-n",
        "0",
        "--has-metadata-key",
        "intake_request",
        "--created-after",
        Temporal.Instant.fromEpochMilliseconds(after).toString(),
      ],
      { cwd: home, timeout: GIT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" },
      (error, stdout) => {
        resolve(error === null && hasBeadsIntakeIssue(stdout, query))
      },
    )
  })
}

/**
 * 課題1件の依頼の文（metadata `intake_request`）。無い・読めないときは `undefined`。
 * 依頼の文は会話内容なので、出力もエラーもログに出さない。
 */
export function readBeadsIntakeRequest(cwd: string, beadsId: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      "bd",
      ["show", "--json", "--", beadsId],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" },
      (error, stdout) => {
        resolve(error === null ? beadsIntakeRequestOf(stdout) : undefined)
      },
    )
  })
}

/**
 * `.beads` の有無と課題の変化の印（{@link readBeadsStampOf}）を読む関数を作る。
 * `.beads` の場所は取れた1回だけ `bd where` で調べて覚え、印に添える。見つからないうちは読むたびに調べ直す。
 * `bd where` がタイムアウトしたときは `.beads` があるものとして印を `undefined` にする。
 * 読みの最中に呼ばれたら新しく起こさず、実行中の読みの結果を渡す（一覧と成果が1つの読み手を共有する）。
 */
export function createBeadsStampReader(
  cwd: string,
  readers: BeadsStampReaders = BD_STAMP_READERS,
): () => Promise<BeadsStamp> {
  // 最後の `bd where` の結果。`found` になるまでは読むたびに調べ直す。
  let workspace: BeadsWorkspace = { kind: "missing" }
  let running: Promise<BeadsStamp> | undefined = undefined

  const readOnce = async (): Promise<BeadsStamp> => {
    if (workspace.kind !== "found") {
      workspace = await readers.readWorkspace(cwd)
    }
    if (workspace.kind === "missing") {
      return { kind: "missing" }
    }
    if (workspace.kind === "timed-out") {
      return { kind: "present", stamp: undefined }
    }
    const { dir } = workspace
    const commit = await readers.readStamp(cwd, dir)
    return { kind: "present", stamp: commit === undefined ? undefined : { workspace: dir, commit } }
  }

  return () => {
    if (running === undefined) {
      const current = readOnce().finally(() => {
        running = undefined
      })
      running = current
    }
    return running
  }
}

/**
 * 複数の作業ツリーの読み手で分け合う口を作る。
 * 同じ `.beads` の印の読みが走っていれば、`bd vc status` を新しく起こさずにその結果を渡す。
 */
export function createSharedBeadsStampReaders(
  readers: BeadsStampReaders = BD_STAMP_READERS,
): BeadsStampReaders {
  const running = new Map<string, Promise<string | undefined>>()
  return {
    readWorkspace: readers.readWorkspace,
    readStamp: (cwd, workspace) => {
      const current =
        running.get(workspace) ??
        readers.readStamp(cwd, workspace).finally(() => {
          running.delete(workspace)
        })
      running.set(workspace, current)
      return current
    },
  }
}

/** `cwd` から `bd` が使う `.beads` の場所を `bd where` で調べる。 */
export function readBeadsWorkspace(cwd: string): Promise<BeadsWorkspace> {
  return new Promise((resolve) => {
    execFile(
      "bd",
      ["where"],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" },
      (error, stdout) => {
        if (error !== null) {
          resolve({ kind: error.killed === true ? "timed-out" : "missing" })
          return
        }
        const firstLine = stdout.split("\n")[0]?.trim()
        resolve(
          firstLine === undefined || firstLine === ""
            ? { kind: "missing" }
            : { kind: "found", dir: firstLine },
        )
      },
    )
  })
}

/** `.beads` が見つからなければ `missing`。あれば課題の変化の印と `.beads` の場所（印が取れないときは `undefined`）。 */
export type BeadsStamp =
  | { readonly kind: "missing" }
  | { readonly kind: "present"; readonly stamp?: BeadsStampKey }

/** {@link createBeadsStampReader} が `bd` を起こす2つの口。`workspace` は `bd where` が返した場所。 */
export type BeadsStampReaders = {
  readonly readWorkspace: (cwd: string) => Promise<BeadsWorkspace>
  readonly readStamp: (cwd: string, workspace: string) => Promise<string | undefined>
}

/** `bd where` の結果。`missing` は `.beads` が見つからない・`bd` が無い。 */
export type BeadsWorkspace =
  | { readonly kind: "found"; readonly dir: string }
  | { readonly kind: "missing" }
  | { readonly kind: "timed-out" }

/** 1件ぶんの形。読めない1件はその1件だけ読み飛ばす（ほかの課題まで「読めない」にしない）。 */
const beadsIssueSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  issue_type: z.string().nullish(),
  dependencies: z.array(z.object({ depends_on_id: z.string(), type: z.string() })).nullish(),
  labels: z.array(z.string()).nullish(),
  metadata: z.unknown().optional(),
  created_at: z.iso.datetime({ offset: true }),
  closed_at: z.iso.datetime({ offset: true }).nullish(),
  close_reason: z.string().nullish(),
  description: z.string().nullish(),
  acceptance_criteria: z.string().nullish(),
  notes: z.string().nullish(),
  external_ref: z.string().nullish(),
})

/** `bd list --json` の出力（課題の配列）を読み替える。配列でない・JSON でないときは `failed`。 */
export function beadsOutcomeOf(stdout: string): BeadsOutcome {
  const parsed = parseJson(stdout)
  if (!Array.isArray(parsed)) {
    return { kind: "failed" }
  }

  const issues = parsed.flatMap((value: unknown) => {
    const issue = beadsIssueSchema.safeParse(value)
    return issue.success ? [beadsIssueOf(issue.data)] : []
  })
  return { kind: "issues", issues }
}

/**
 * `cwd` の課題の変化の印（`bd vc status --json` の `commit`。Beads の Dolt の HEAD）。
 * bd 1.3.1 では課題の作成・更新・ラベル・コメント・依存・クローズのどれでも変わり、読むだけでは変わらない。
 * `bd` が無い・落ちた・時間切れ・形が違うときは `undefined`。
 */
function readBeadsStampOf(cwd: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(
      "bd",
      ["vc", "status", "--json"],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" },
      (error, stdout) => {
        resolve(error === null ? beadsStampOfVcStatus(stdout) : undefined)
      },
    )
  })
}

const BD_STAMP_READERS: BeadsStampReaders = {
  readWorkspace: readBeadsWorkspace,
  readStamp: readBeadsStampOf,
}

const vcStatusSchema = z.object({ commit: z.string().min(1) })

/** `bd vc status --json` の出力から `commit` を取り出す。JSON でない・`commit` が無い・空なら `undefined`。 */
function beadsStampOfVcStatus(stdout: string): string | undefined {
  const status = vcStatusSchema.safeParse(parseJson(stdout))
  return status.success ? status.data.commit : undefined
}

const intakeIssuesSchema = z.array(
  z.object({ metadata: z.record(z.string(), z.unknown()).optional().catch(undefined) }),
)

/** `bd list --json` の出力に、依頼の文と作業先の両方が一致する課題があるか。 */
function hasBeadsIntakeIssue(stdout: string, query: BeadsIntakeQuery): boolean {
  const issues = intakeIssuesSchema.safeParse(parseJson(stdout))
  return (
    issues.success &&
    issues.data.some(
      ({ metadata }) =>
        metadata?.["intake_request"] === query.request && metadata["work_repo"] === query.workRepo,
    )
  )
}

/** `bd show --json` の出力（課題1件の配列）から依頼の文を取り出す。 */
function beadsIntakeRequestOf(stdout: string): string | undefined {
  const issues = intakeIssuesSchema.safeParse(parseJson(stdout))
  return issues.success
    ? intakeRequestTextSchema.safeParse(issues.data[0]?.metadata?.["intake_request"]).data
    : undefined
}

// `bd list` は `-n 0` を付けないと50件で打ち切る。`--all` を付けないと閉じた課題を出さない。
const ALL_WITHOUT_BODY_ARGS = ["--all", "-n", "0", "--brief"] as const
const UNFINISHED_ARGS = ["-n", "0"] as const
// エピックは一覧の行にならないので、本文を付ける閉じた課題の枠を使わせない。
const RECENT_CLOSED_ARGS = [
  "--status",
  "closed",
  "--exclude-type",
  "epic",
  "--sort",
  "closed",
  "-n",
  String(CLOSED_TASK_DISPLAY_LIMIT),
] as const

/** 指す先が無いときの、依存で指す古い閉じた課題の読み。前回と同じ参照で比べられるよう1つにしておく。 */
const NO_POINTED_ISSUES: BeadsOutcome = { kind: "issues", issues: [] }

/**
 * 全件を本文なしで読み、本文は閉じていない課題・閉じた新しい課題・閉じていない課題が依存で指す古い閉じた課題の
 * 3本から id で付ける（3本目は指す先があるときだけ起こす）関数を作る。
 * 本文つきの読みにしか無い課題（読みのあいだに足された課題）は出さない。
 * `bd list` の1本ごとに出力が前回と同じなら読み替えを飛ばし、4本とも前回と同じ結果なら合わせた結果も前回の参照を返す。
 */
function createAllBeadsIssuesLister(): (cwd: string) => Promise<BeadsOutcome> {
  const outcomeOf = {
    all: createReusingOutcomeOf(),
    unfinished: createReusingOutcomeOf(),
    recentClosed: createReusingOutcomeOf(),
    pointed: createReusingOutcomeOf(),
  }
  let lastMerge:
    | { readonly parts: readonly BeadsOutcome[]; readonly merged: BeadsOutcome }
    | undefined = undefined

  return async (cwd) => {
    const allPromise = listBeadsIssues(cwd, ALL_WITHOUT_BODY_ARGS, outcomeOf.all)
    const recentClosedPromise = listBeadsIssues(cwd, RECENT_CLOSED_ARGS, outcomeOf.recentClosed)
    const unfinished = await listBeadsIssues(cwd, UNFINISHED_ARGS, outcomeOf.unfinished)
    const [all, recentClosed] = await Promise.all([allPromise, recentClosedPromise])
    if (all.kind !== "issues" || unfinished.kind !== "issues" || recentClosed.kind !== "issues") {
      return [all, unfinished, recentClosed].some((outcome) => outcome.kind === "failed")
        ? { kind: "failed" }
        : { kind: "timed-out" }
    }

    const recentClosedIds = new Set(recentClosed.issues.map((issue) => issue.id))
    const closedIds = new Set(
      all.issues.filter((issue) => issue.status === "closed").map((issue) => issue.id),
    )
    const pointedIds = unique(
      unfinished.issues
        .flatMap((issue) => issue.blockedBy)
        .filter((id) => closedIds.has(id) && !recentClosedIds.has(id)),
    )
    const pointed =
      pointedIds.length === 0
        ? NO_POINTED_ISSUES
        : await listBeadsIssues(
            cwd,
            ["--all", "-n", "0", "--id", pointedIds.join(",")],
            outcomeOf.pointed,
          )
    if (pointed.kind !== "issues") {
      return pointed
    }

    const parts = [all, unfinished, recentClosed, pointed]
    const previous = lastMerge
    if (previous !== undefined && parts.every((part, index) => part === previous.parts[index])) {
      return previous.merged
    }
    const merged = withBodies(all.issues, [
      ...unfinished.issues,
      ...recentClosed.issues,
      ...pointed.issues,
    ])
    lastMerge = { parts, merged }
    return merged
  }
}

/** 本文を持つ課題の本文を、全件の同じ id の課題に付ける。 */
function withBodies(all: readonly BeadsIssue[], bodies: readonly BeadsIssue[]): BeadsOutcome {
  const withBody = new Map(bodies.map((issue) => [issue.id, issue]))
  return {
    kind: "issues",
    issues: all.map((issue) => {
      const body = withBody.get(issue.id)
      return body === undefined
        ? issue
        : {
            ...issue,
            description: body.description,
            acceptanceCriteria: body.acceptanceCriteria,
            notes: body.notes,
          }
    }),
  }
}

/**
 * {@link beadsOutcomeOf} を、出力が前回とバイト単位で同じなら読み替えずに前回の結果を返す形にする。
 * 出力そのものは覚えず、sha256 の要約で比べる（全件の出力は数 MB になる）。
 */
function createReusingOutcomeOf(): (stdout: string) => BeadsOutcome {
  let previous: { readonly digest: string; readonly outcome: BeadsOutcome } | undefined = undefined
  return (stdout) => {
    const digest = createHash("sha256").update(stdout).digest("hex")
    if (previous?.digest === digest) {
      return previous.outcome
    }
    const outcome = beadsOutcomeOf(stdout)
    previous = { digest, outcome }
    return outcome
  }
}

function listBeadsIssues(
  cwd: string,
  args: readonly string[],
  outcomeOf: (stdout: string) => BeadsOutcome = beadsOutcomeOf,
): Promise<BeadsOutcome> {
  return new Promise((resolve) => {
    execFile(
      "bd",
      ["list", "--json", "--flat", ...args],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES, encoding: "utf8" },
      (error, stdout) => {
        if (error === null) {
          resolve(outcomeOf(stdout))
        } else {
          resolve({ kind: error.killed === true ? "timed-out" : "failed" })
        }
      },
    )
  })
}

const metadataSchema = z.record(z.string(), z.unknown())
const difficultySchema = z.enum(TASK_DIFFICULTIES)
const loopableSchema = z.enum(TASK_LOOPABLES)
const workRepoSchema = z.string().min(1)
const importanceSchema = z.enum(TASK_IMPORTANCES).catch("normal")
const urgencySchema = z.enum(TASK_URGENCIES).catch("normal")
const fromDraftSchema = z.string().min(1)
const intakeRequestTextSchema = z.string().min(1)
const DRAFT_MARK = "Y"

function beadsIssueOf(issue: z.infer<typeof beadsIssueSchema>): BeadsIssue {
  const metadata = metadataSchema.safeParse(issue.metadata)
  const difficulty = difficultySchema.safeParse(metadata.data?.["difficulty"])
  const loopable = loopableSchema.safeParse(metadata.data?.["loopable"])
  return {
    id: issue.id,
    title: issue.title,
    status: issue.status,
    blockedBy: dependencyTargetsOf(issue, "blocks"),
    parentIds: dependencyTargetsOf(issue, "parent-child"),
    isEpic: issue.issue_type === "epic",
    labels: issue.labels ?? [],
    difficulty: difficulty.success ? difficulty.data : undefined,
    loopable: loopable.success ? loopable.data : undefined,
    workRepo: workRepoSchema.safeParse(metadata.data?.["work_repo"]).data,
    importance: importanceSchema.parse(metadata.data?.["importance"]),
    urgency: urgencySchema.parse(metadata.data?.["urgency"]),
    draft: metadata.data?.["draft"] === DRAFT_MARK,
    closeReason: nonBlankString(issue.close_reason),
    fromDraft: fromDraftSchema.safeParse(metadata.data?.["from_draft"]).success,
    fromIntake: intakeRequestTextSchema.safeParse(metadata.data?.["intake_request"]).success,
    createdAtEpochMilliseconds: epochMillisecondsOf(issue.created_at),
    closedAtEpochMilliseconds:
      issue.closed_at === null || issue.closed_at === undefined
        ? undefined
        : epochMillisecondsOf(issue.closed_at),
    description: issue.description ?? "",
    acceptanceCriteria: issue.acceptance_criteria ?? "",
    notes: issue.notes ?? "",
    externalRef: nonBlankString(issue.external_ref),
  }
}

function dependencyTargetsOf(
  issue: z.infer<typeof beadsIssueSchema>,
  type: "blocks" | "parent-child",
): readonly string[] {
  return (issue.dependencies ?? [])
    .filter((dependency) => dependency.type === type)
    .map((dependency) => dependency.depends_on_id)
}

function epochMillisecondsOf(isoDateTime: string): number {
  return Temporal.Instant.from(isoDateTime).epochMilliseconds
}
