// ハブのページの表示の形。ハブのサーバ（`scripts/hub/`）が組み、ページは snapshot の口で受けたところで1回 parse する。
// 字はサーバが作り、ページは並べるだけ。

import { z } from "zod"

const hubWorktreeRefSchema = z.object({
  path: z.string(),
  name: z.string(),
  /** ホームを `~` にしたパス。 */
  place: z.string(),
  removal: z.enum(["none", "remove", "stop-and-remove"]),
})

/** `url` は起動トークン入りの部屋の URL で、ページのメモリにだけ置く。 */
const hubRoomSchema = z.object({
  number: z.number(),
  port: z.number(),
  name: z.string(),
  url: z.string(),
  place: z.string(),
  detail: z.string(),
  owner: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("spawned"), child: z.number(), worktree: z.string() }),
    z.object({ kind: z.literal("external") }),
  ]),
})

const hubRowSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("room"),
    port: z.number(),
    worktree: hubWorktreeRefSchema.optional(),
  }),
  z.object({
    kind: z.literal("starting"),
    child: z.number(),
    name: z.string(),
    cwd: z.string(),
    note: z.string(),
    worktree: hubWorktreeRefSchema.optional(),
  }),
  z.object({
    kind: z.literal("failed"),
    child: z.number(),
    name: z.string(),
    cwd: z.string(),
    label: z.string(),
    note: z.string(),
    restartable: z.boolean(),
    worktree: hubWorktreeRefSchema.optional(),
  }),
  z.object({
    kind: z.literal("roomless"),
    worktree: hubWorktreeRefSchema,
    branch: z.string().optional(),
  }),
  z.object({
    kind: z.literal("lane"),
    task: z.string(),
    name: z.string(),
    path: z.string(),
    leftover: z.boolean(),
  }),
])

const hubGroupSchema = z.object({
  heading: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("repository"), name: z.string(), path: z.string() }),
    z.object({ kind: z.literal("other") }),
  ]),
  roomCount: z.number(),
  rows: z.array(hubRowSchema),
})

/** 追加のダイアログの選択肢。パスの字は `~` にして渡し、ページはホームを知らない。 */
const hubAddRoomChoicesSchema = z.object({
  worktrees: z.array(z.object({ path: z.string(), name: z.string(), detail: z.string() })),
  creations: z.array(
    z.object({
      repository: z.object({ name: z.string(), path: z.string() }),
      name: z.string(),
      hint: z.string(),
      parent: z.string(),
      branches: z.array(z.string()),
      hasLockfile: z.boolean(),
    }),
  ),
})

/** `rooms` は番号の順で、格子のマスと 1〜9 のキーの並び。`stopAllRoomPorts` は「全部止めて終わる」で止まる部屋。 */
export const hubSnapshotSchema = z.object({
  revision: z.number(),
  canBringToFront: z.boolean(),
  /** 歯車の設定の、サイドバーの既定の幅（px）。覚えた幅が無いときに使う。 */
  listWidth: z.number(),
  stopAllRoomPorts: z.array(z.number()),
  rooms: z.array(hubRoomSchema),
  groups: z.array(hubGroupSchema),
  addRoom: hubAddRoomChoicesSchema,
})

export type HubSnapshot = z.infer<typeof hubSnapshotSchema>

export type HubRoom = HubSnapshot["rooms"][number]

export type HubGroup = HubSnapshot["groups"][number]

export type HubRow = HubGroup["rows"][number]

export type HubWorktreeRef = z.infer<typeof hubWorktreeRefSchema>

export type HubAddRoomChoices = HubSnapshot["addRoom"]

/** 行の鍵。読み直しをまたいで同じ行を指し、行の結果の置き場もこの鍵で引く。 */
export type HubRowKey = string

export function hubRowKeyOf(row: HubRow): HubRowKey {
  switch (row.kind) {
    case "room":
      return `room-${String(row.port)}`
    case "starting":
    case "failed":
      return `child-${String(row.child)}`
    case "roomless":
      return `roomless-${row.worktree.path}`
    case "lane":
      return `lane-${row.path}`
  }
}
