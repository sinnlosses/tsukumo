// 同じ `.beads` を見る部屋（tsukumo のプロセス）の間で、課題の一覧の読みを記録ファイルで分ける。
// 記録は `.beads` の場所ごとに1つで、合わせたあとの一覧・書き手が読む前に取った印・読み始めた時刻を持つ。
// 読むのは錠を取れた部屋だけで、ほかの部屋は記録を見直しながら待つ。
// 記録に入るのは Beads の課題の要約と本文だけで、会話は入らない。本文を含むのでログには出さない。

import { createHash } from "node:crypto"
import { join } from "node:path"

import { z } from "zod"

import {
  TASK_DIFFICULTIES,
  TASK_IMPORTANCES,
  TASK_LOOPABLES,
  TASK_URGENCIES,
} from "../../../../shared/repository/task-summary.ts"
import { fileStampOf } from "../../../adapter/lib/file-stamp.ts"
import { versionedJsonFile } from "../../../adapter/lib/json-file.ts"
import type { QueryLock, QueryLockPort } from "../../../core/query/throwaway-query.ts"
import { GIT_TIMEOUT_MS } from "../git.ts"
import type { BeadsIssue, BeadsIssuesReader, BeadsOutcome, BeadsStampKey } from "./beads-port.ts"

/** 外の世界に触る口。 */
export type BeadsIssueShareParts = {
  /** 部屋の間で分けずに課題を読む。 */
  readonly listIssues: (cwd: string) => Promise<BeadsOutcome>
  /** 記録と錠を置くディレクトリ。 */
  readonly dir: () => string
  /** 鍵は錠のファイルのパス。 */
  readonly lock: QueryLockPort<string>
  /** 壁時計（エポックミリ秒）。読み始めた時刻を部屋の間で比べる。 */
  readonly now: () => number
  readonly pause: (ms: number) => Promise<void>
}

/** 印が動かなくても読み直す間隔。印が書き込みを取りこぼしたときに結果が古いまま残る長さの上限になる。 */
const BEADS_REREAD_INTERVAL_MS = 60_000

/** 錠が取れないとき、記録を見直すまでの間。 */
const WAIT_STEP_MS = 50

/**
 * これより古い錠は、落ちた書き手の残りとして取り直す。待ちの上限にもなる。
 * 書き手の読みは `bd list` の2段で、それぞれ `GIT_TIMEOUT_MS` で切れるので、それより長くとる。
 */
const LOCK_STALE_MS = 4 * GIT_TIMEOUT_MS

/** 記録の形の版。形を変えたら上げ、古い記録と見分ける。 */
const RECORD_VERSION = 2

// JSON は `undefined` の欄を落とすので、`undefined` を持てる欄は欠けていてもよいものとして読む。
const beadsIssueSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  blockedBy: z.array(z.string()),
  parentIds: z.array(z.string()).optional(),
  isEpic: z.boolean().optional(),
  labels: z.array(z.string()),
  difficulty: z.enum(TASK_DIFFICULTIES).optional(),
  loopable: z.enum(TASK_LOOPABLES).optional(),
  workRepo: z.string().optional(),
  importance: z.enum(TASK_IMPORTANCES),
  urgency: z.enum(TASK_URGENCIES),
  draft: z.boolean(),
  closeReason: z.string().optional(),
  fromDraft: z.boolean().optional(),
  createdAtEpochMilliseconds: z.number(),
  closedAtEpochMilliseconds: z.number().optional(),
  description: z.string(),
  acceptanceCriteria: z.string(),
  notes: z.string(),
  externalRef: z.string().optional(),
}) satisfies z.ZodType<BeadsIssue>

const recordSchema = z.object({
  /** ファイル名の要約の取り違えを見分ける。 */
  workspace: z.string(),
  /** 書き手が読む前に取った印。 */
  commit: z.string(),
  /** 書き手が読み始める直前の壁時計（エポックミリ秒）。 */
  readStartedAt: z.number(),
  issues: z.array(beadsIssueSchema),
})

type IssuesOutcome = Extract<BeadsOutcome, { kind: "issues" }>

/** 覚えた1回ぶんの読み。`fileStamp` はその中身を持つ記録ファイルの刻印で、書き終える前は無い。 */
type SharedRead = {
  readonly workspace: string
  readonly commit: string
  readonly readStartedAt: number
  readonly outcome: IssuesOutcome
  readonly fileStamp?: string
}

type SharePaths = { readonly record: string; readonly lock: string }

/**
 * 部屋の間で分ける読みを作る。プロセスの中の覚えは場所ごとに1つで、同じ場所・同じ印の読みが走っていれば束ねる。
 * 書き手は読んだ結果を先に返し、記録の書き込みと錠を外すのはそのあと。
 */
export function createBeadsIssueShare(parts: BeadsIssueShareParts): BeadsIssuesReader {
  const remembered = new Map<string, SharedRead>()
  const running = new Map<
    string,
    { readonly commit: string; readonly outcome: Promise<BeadsOutcome> }
  >()

  const isFresh = (read: SharedRead, stamp: BeadsStampKey): boolean =>
    read.workspace === stamp.workspace &&
    read.commit === stamp.commit &&
    isWithinRereadInterval(parts.now() - read.readStartedAt)

  /** 記録ファイルの中身。刻印が覚えと同じなら開かずに覚えを返す。無い・読めないときも覚えを返す。 */
  const lookRecord = async (path: string, workspace: string): Promise<SharedRead | undefined> => {
    const fileStamp = await fileStampOf(path)
    const known = remembered.get(workspace)
    if (known?.fileStamp === fileStamp) {
      return known
    }
    const record = recordFileOf(path).read()
    if (record === undefined) {
      return known
    }
    const { issues, ...header } = record
    const read: SharedRead = { ...header, outcome: { kind: "issues", issues }, fileStamp }
    remembered.set(workspace, read)
    return read
  }

  const publish = async (path: string, read: SharedRead, lock: QueryLock): Promise<void> => {
    const written = recordFileOf(path).write({
      workspace: read.workspace,
      commit: read.commit,
      readStartedAt: read.readStartedAt,
      issues: read.outcome.issues,
    })
    if (written && remembered.get(read.workspace) === read) {
      remembered.set(read.workspace, { ...read, fileStamp: await fileStampOf(path) })
    }
    lock.release()
  }

  const readAsWriter = async (
    cwd: string,
    stamp: BeadsStampKey,
    paths: SharePaths,
    lock: QueryLock,
  ): Promise<BeadsOutcome> => {
    const readStartedAt = parts.now()
    const outcome = await parts.listIssues(cwd)
    if (outcome.kind !== "issues") {
      lock.release()
      return outcome
    }
    const read: SharedRead = {
      workspace: stamp.workspace,
      commit: stamp.commit,
      readStartedAt,
      outcome,
    }
    remembered.set(stamp.workspace, read)
    setImmediate(() => {
      void publish(paths.record, read, lock)
    })
    return outcome
  }

  const readShared = async (cwd: string, stamp: BeadsStampKey): Promise<BeadsOutcome> => {
    const paths = sharePathsOf(parts.dir(), stamp.workspace)
    for (;;) {
      const before = await lookRecord(paths.record, stamp.workspace)
      if (before !== undefined && isFresh(before, stamp)) {
        return before.outcome
      }
      const lock = parts.lock(
        paths.lock,
        LOCK_STALE_MS,
        Temporal.Instant.fromEpochMilliseconds(parts.now()),
      )
      if (lock !== undefined) {
        const afterLock = await lookRecord(paths.record, stamp.workspace)
        if (afterLock !== undefined && isFresh(afterLock, stamp)) {
          lock.release()
          return afterLock.outcome
        }
        return readAsWriter(cwd, stamp, paths, lock)
      }
      await parts.pause(WAIT_STEP_MS)
    }
  }

  return (cwd, stamp) => {
    if (stamp === undefined) {
      return parts.listIssues(cwd)
    }
    const known = remembered.get(stamp.workspace)
    if (known !== undefined && isFresh(known, stamp)) {
      return Promise.resolve(known.outcome)
    }
    const current = running.get(stamp.workspace)
    if (current?.commit === stamp.commit) {
      return current.outcome
    }
    const outcome = readShared(cwd, stamp).finally(() => {
      if (running.get(stamp.workspace)?.outcome === outcome) {
        running.delete(stamp.workspace)
      }
    })
    running.set(stamp.workspace, { commit: stamp.commit, outcome })
    return outcome
  }
}

/** 時計が戻ったとき（負の経過）も間隔の外として読み直す。 */
function isWithinRereadInterval(elapsedMs: number): boolean {
  return elapsedMs >= 0 && elapsedMs < BEADS_REREAD_INTERVAL_MS
}

function recordFileOf(path: string) {
  return versionedJsonFile({ version: RECORD_VERSION, schema: recordSchema, path })
}

/** 場所ごとの記録と錠のパス。名前は場所の要約で、取り違えは記録の `workspace` で見分ける。 */
function sharePathsOf(dir: string, workspace: string): SharePaths {
  const name = createHash("sha256").update(workspace).digest("hex").slice(0, 16)
  return { record: join(dir, `${name}.json`), lock: join(dir, `${name}.lock`) }
}
