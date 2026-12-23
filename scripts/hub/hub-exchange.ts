// ハブのサーバの口が受け取るもの（サーバの設定と要求1件ぶん）と、本文が字だけの答えの書き方。

import type { IncomingMessage, ServerResponse } from "node:http"

import type { Host } from "../../src/server/host/core/host.ts"
import type { UiBundle } from "../../src/server/view-server/adapter/build/bundle.ts"
import type { AppearanceColorOverride } from "../../src/shared/session/gear-preference.ts"
import type { ReopenRequest } from "./reopen-hub.ts"
import type { HubChildState } from "./room-slot.ts"
import type { HubChildren } from "./spawn-children.ts"
import type { HubWorktrees } from "./worktree-create.ts"
import type { createWorktreeRemovalRoutes } from "./worktree-remove-route.ts"

/**
 * `children` はハブが起こした子の持ち主で、部屋の操作の宛先は子の番号だけ。`worktrees` は作業ツリーの操作の口。
 * `isStopping` が真のあいだは打ち直し・追加・作業ツリーの作成と削除・起こし直しを 503 で断り、受け手も持ち主も呼ばない。
 */
export type HubServerOptions = {
  readonly key: string
  /** ハブを打った cwd。そのリポジトリの作業ツリーも並べる。 */
  readonly cwd: string
  readonly host: Host
  /** 起動時に読んだ React のページの組み立て物（`UI_TARGETS` の `hub`）。 */
  readonly pageBundle: UiBundle
  /** 歯車の色の上書き。殻を返すたびに読む。 */
  readonly readAppearanceColor: () => AppearanceColorOverride
  /** 歯車の設定の、サイドバーの既定の幅（px）。snapshot を返すたびに読む。 */
  readonly readListWidth: () => number
  readonly worktrees: HubWorktrees
  readonly children: Pick<
    HubChildren,
    "start" | "startPrepared" | "stopChild" | "restartChild" | "states" | "revision"
  >
  readonly isStopping: () => boolean
  readonly onReopen: (request: ReopenRequest) => Promise<void>
  readonly onStopAll: () => Promise<void>
}

/** 作業ツリーの検査と削除の口と、ハブ自身を起こしたチェックアウトの根（realpath）。 */
export type WorktreeRemoval = {
  readonly hubCheckout: string
  readonly routes: ReturnType<typeof createWorktreeRemovalRoutes>
}

/** 要求1件ぶん。`states` は本文を読む前に読んだ子の今。 */
export type HubExchange = {
  readonly request: IncomingMessage
  readonly response: ServerResponse
  readonly hub: HubServerOptions
  readonly removal: WorktreeRemoval
  readonly states: readonly HubChildState[]
}

export function writeText(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
  })
  response.end(body)
}
