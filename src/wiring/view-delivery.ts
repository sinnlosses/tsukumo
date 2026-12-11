// ビューの配信。
// ブラウザ側の配り方（組み立て済みの対か、Vite の開発サーバか）と、開いているタブを持ち、`127.0.0.1` のサーバ・`/ws`・開発サーバを1つに束ねる。
// 可変なのは「開発サーバの状態」「開いているタブ」「セッションが繋がるまで差し替えを待つ読み口」の3つで、どれもこのファイルの外へ出ない。

import type { IncomingMessage, Server } from "node:http"
import process from "node:process"

import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import type { ReportImageShelf } from "../server/report/core/image/report-image-shelf.ts"
import type { PromptImageShelf } from "../server/session-driver/core/prompt-image-shelf.ts"
import { readRememberedGearPreferences } from "../server/session/adapter/remembered-default.ts"
import type { UiBundle } from "../server/view-server/adapter/build/bundle.ts"
import { watchSource } from "../server/view-server/adapter/build/source-watch.ts"
import {
  browserSourceDir,
  readSourcePair,
  startUiDevServer,
  type UiDevServer,
} from "../server/view-server/adapter/build/ui-dev-server.ts"
import { attachSessionSocket } from "../server/view-server/adapter/rpc/session-socket.ts"
import type { ServeItemAsset, ViewUi } from "../server/view-server/adapter/server-port.ts"
import { createStartupToken, startViewServer } from "../server/view-server/adapter/server.ts"
import { startOnResolvedPort } from "../server/view-server/core/port-resolution.ts"
import {
  type SourcePair,
  stepUiDevServerLifecycle,
  type UiDevServerEffect,
  type UiDevServerEvent,
  type UiDevServerLifecycle,
} from "../server/view-server/core/ui-dev-server-lifecycle.ts"
import { swallowedFailureFootprint } from "../shared/diagnostic/swallowed-failure.ts"
import type { RefreshTarget, ServerFrame } from "../shared/frame.ts"
import { type SessionDigest, UNAVAILABLE_SESSION_DIGEST } from "../shared/session/session-digest.ts"
import type { SessionId } from "../shared/session/session-id.ts"
import {
  type ContextUsageReport,
  UNAVAILABLE_CONTEXT_USAGE,
} from "../shared/usage/context-usage.ts"
import { type PlanUsageReport, UNAVAILABLE_PLAN_USAGE } from "../shared/usage/plan-usage.ts"
import type { ResolvedViewPort } from "../shared/view-server/view-port.ts"
import type { CurrentCharacter } from "./current-character.ts"
import { createRpcRouter, type RpcRouterPorts } from "./router.ts"
import type { StartedSession } from "./session-start.ts"

export type ViewDeliveryOptions = {
  /** どのポートで試すか（決めるのは `resolveViewPort`）。 */
  readonly portResolution: ResolvedViewPort
  /**
   * 起動のときに読んだブラウザ側の1組（`dist/browser/` に置いてあるもの）。
   * `--dev` でも開発サーバを起こすまではこれを配り、サーバ側のソースが変わったらこれへ戻る。
   */
  readonly bundle: UiBundle
  /** `/character/<pack>/<file>` に配る1件の出どころ。 */
  readonly character: CurrentCharacter
  /** `/item/<file>` に配る1件の出どころ。 */
  readonly serveItemAsset: ServeItemAsset
  /** 各機能の組み立て（`wire<機能>`）が返した `/rpc` の読み口。セッションが繋がってから本物になる4本はここに無く、配信が差し替える。 */
  readonly rpc: Omit<
    RpcRouterPorts,
    "refreshTasks" | "readContextUsage" | "readPlanUsage" | "readSessionDigest"
  >
  /**
   * 依頼に添えた画像の原寸の格納先（`/prompt-image/<id>` に配る原寸の出どころ）。
   * ここは引くだけで、置くのと捨てるのはセッションの側。
   */
  readonly promptImageShelf: PromptImageShelf
  /** `image` の部品の画像の格納先（`/report-image/` に配る画像の出どころ）。ここは引くだけ。 */
  readonly reportImageShelf: ReportImageShelf
  /** 診断ログの口。 */
  readonly diagnosticLog: DiagnosticLog
  /** 診断ログに書く「いま」を読む時計。 */
  readonly now: () => number
  /** `src/browser/` の中身が変わったら Vite の開発サーバを起こし、以後の保存を HMR で当てるか（`--dev`）。 */
  readonly devServer: boolean
}

/** 配り始めた結果。失敗は起動時の前提不足なので、理由だけを返して呼び出し側が即時終了する。 */
export type ViewDeliveryResult =
  | {
      readonly kind: "ok"
      /** 利用者が開く URL（起動トークン付き）。タブを開き直すときもこれをそのまま使う。 */
      readonly url: string
      /** 実際に待ち受けているポート。セッションの印の目印（`sessionTag`）がここから決まるので返す。 */
      readonly port: number
      /** 開いたタブとセッションを繋ぐ（`/ws` の受け口を足し、コマンドの手続きを載せる）。 */
      readonly connect: (session: StartedSession) => void
    }
  | { readonly kind: "failed"; readonly reason: string }

/**
 * ビューを配り始める。
 * セッションはまだ繋がない。
 * 先に配れることを確かめてから起こすので、ポートが取れずに終わるときに claude の子プロセスを残さない。
 */
export async function startViewDelivery(options: ViewDeliveryOptions): Promise<ViewDeliveryResult> {
  // ビューサーバ（`/prompt-image`・`/rpc`）と WebSocket が同じ1つを見る。
  const token = createStartupToken()
  // 開いているタブ。
  // セッションのイベントとは別に押したいもの（`refresh`）があるので、購読をセッションに渡すついでにここでも持つ。
  const viewers = new Set<(frame: ServerFrame) => void>()
  const uiDelivery = options.devServer
    ? deliverUiWithLazyDevServer(options.bundle, viewers)
    : deliverBundledUi(options.bundle)
  // セッションから引く読み口の4つ。
  // セッションは配り始めたあとに繋がるので、繋がるまでは「取れない」を返すものを置いておき、`connect` で本物に差し替える。
  let readContextUsage: () => Promise<ContextUsageReport> = unavailableContextUsage
  let readPlanUsage: () => Promise<PlanUsageReport> = unavailablePlanUsage
  let refreshTasks: () => Promise<void> = noTasksToRefresh
  let readSessionDigest: (sessionId: SessionId) => Promise<SessionDigest> = unavailableSessionDigest

  const rpcRouter = createRpcRouter({
    ...options.rpc,
    refreshTasks: () => refreshTasks(),
    readContextUsage: () => readContextUsage(),
    readPlanUsage: () => readPlanUsage(),
    readSessionDigest: (sessionId) => readSessionDigest(sessionId),
  })

  const started = await startOnResolvedPort(options.portResolution, (port) =>
    startViewServer(port, {
      ui: uiDelivery.ui,
      serveCharacterAsset: (location, version) => options.character.serveAsset(location, version),
      serveItemAsset: options.serveItemAsset,
      findPromptImage: (id) => options.promptImageShelf.find(id),
      findReportImage: (toolUseId, path) => options.reportImageShelf.find(toolUseId, path),
      rpcRouter,
      token,
      onRuntimeError: (error) => reportSwallowedFailure(options, "http-server-error", error),
      readGearPreferences: () => readRememberedGearPreferences(),
    }),
  )
  if (started.kind === "failed") {
    return { kind: "failed", reason: started.reason }
  }
  const server = started.server
  uiDelivery.startWatching(server.httpServer)

  return {
    kind: "ok",
    url: `${server.layoutUrl}?t=${token}`,
    port: started.port,
    connect: ({ manager, socketRouter }) => {
      readContextUsage = manager.readContextUsage
      readPlanUsage = manager.readPlanUsage
      refreshTasks = manager.refreshTasks
      readSessionDigest = manager.readSessionDigest
      attachSessionSocket({
        httpServer: server.httpServer,
        token,
        origin: new URL(server.layoutUrl).origin,
        onMessageFailure: (error) => reportSwallowedFailure(options, "socket-message", error),
        onConnectionError: (error) => reportSwallowedFailure(options, "socket-connection", error),
        subscribe: (send) => {
          viewers.add(send)
          const unsubscribe = manager.subscribe(send)
          return () => {
            viewers.delete(send)
            unsubscribe()
          }
        },
        socketRouter,
        commandSession: manager.commandSession,
        yieldsUpgrade: uiDelivery.yieldsUpgrade,
      })
    },
  }
}

/** ブラウザ側の配り方と、HMR の WebSocket の upgrade を開発サーバへ譲るか。 */
type UiDelivery = {
  readonly ui: () => ViewUi
  readonly yieldsUpgrade: (request: IncomingMessage) => boolean
  /** listen のあとに1回だけ呼ぶ。 */
  readonly startWatching: (httpServer: Server) => void
}

function deliverBundledUi(bundle: UiBundle): UiDelivery {
  const ui: ViewUi = { kind: "bundle", bundle }
  return { ui: () => ui, yieldsUpgrade: () => false, startWatching: () => {} }
}

/**
 * 起こすまでは組み立て済みの対を配り、`src/browser/` を見張る。
 * 起こす・下ろすの判断は `stepUiDevServerLifecycle` が持ち、ここは決まった動作を行うだけ。
 */
function deliverUiWithLazyDevServer(
  bundle: UiBundle,
  viewers: ReadonlySet<(frame: ServerFrame) => void>,
): UiDelivery {
  const bundled: ViewUi = { kind: "bundle", bundle }
  // 起動のときの指紋。listen を待たせないので Promise のまま持つ。
  const atStartup = readSourcePair()
  let lifecycle: UiDevServerLifecycle<UiDevServer> = { kind: "dormant", heldNoticeShown: false }

  const startWatching = (httpServer: Server): void => {
    // 動作より先に状態を進める。比べが2本重なっても、2本目は起動中の状態で退けられて起動が重ならない。
    const dispatch = (event: UiDevServerEvent<UiDevServer>): void => {
      const step = stepUiDevServerLifecycle(lifecycle, event)
      lifecycle = step.next
      perform(step.effect)
    }
    const perform = (effect: UiDevServerEffect<UiDevServer>): void => {
      switch (effect.kind) {
        case "none": {
          break
        }
        case "start": {
          // 以後の保存は Vite の見張りと `hotUpdate` が受け持つ。
          watch.close()
          void startDevServer(httpServer, atStartup, dispatch)
          break
        }
        case "notice-held": {
          process.stderr.write(
            "tsukumo: サーバ側のソース（src/ の browser 以外）が起動時から変わっているので、開発サーバを起こさない（tsukumo を上げ直すまで src/browser/ の保存は反映しない）\n",
          )
          break
        }
        case "reload": {
          pushRefresh(viewers, "page")
          break
        }
        case "notice-start-failed": {
          process.stderr.write(
            `tsukumo: 開発サーバを起こせなかったので、起動のときの画面のまま続ける: ${effect.reason}\n`,
          )
          break
        }
        case "retire": {
          process.stderr.write(
            "tsukumo: サーバ側のソース（src/ の browser 以外）が起動時から変わったので、HMR を止めて起動のときの画面へ戻し、開発サーバを下ろす（tsukumo を上げ直すまで反映しない）\n",
          )
          pushRefresh(viewers, "page")
          // `hotUpdate` の中から同期で呼ばれているので、抜けてから下ろす。
          setImmediate(() => {
            effect.server.close().catch((error: unknown) => {
              process.stderr.write(`tsukumo: 開発サーバを下ろせなかった: ${describeError(error)}\n`)
            })
          })
          break
        }
      }
    }
    const watch = watchSource(browserSourceDir(), {
      onChange: () => {
        void compareWithStartup(atStartup, dispatch)
      },
      onError: (error) => {
        process.stderr.write(
          `tsukumo: src/browser/ の見張りが止まったので、開発サーバを起こさない: ${describeError(error)}\n`,
        )
      },
    })
  }

  return {
    ui: () =>
      lifecycle.kind === "running" ? { kind: "dev", devServer: lifecycle.server } : bundled,
    yieldsUpgrade: (request) =>
      lifecycle.kind === "running" && lifecycle.server.ownsUpgrade(request),
    startWatching,
  }
}

async function compareWithStartup(
  atStartup: Promise<SourcePair>,
  dispatch: (event: UiDevServerEvent<UiDevServer>) => void,
): Promise<void> {
  const [startup, now] = await Promise.all([atStartup, readSourcePair()])
  dispatch({ kind: "browser-source-changed", atStartup: startup, now })
}

function startDevServer(
  httpServer: Server,
  atStartup: Promise<SourcePair>,
  dispatch: (event: UiDevServerEvent<UiDevServer>) => void,
): Promise<void> {
  return startUiDevServer({
    httpServer,
    startupServerSource: atStartup.then((sources) => sources.server),
    onServerSourceChanged: () => {
      dispatch({ kind: "server-source-changed" })
    },
  }).then(
    (server) => {
      dispatch({ kind: "start-succeeded", server })
    },
    (error: unknown) => {
      dispatch({ kind: "start-failed", reason: describeError(error) })
    },
  )
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * ビューサーバ・`/ws` が握りつぶしていた失敗を診断ログへ書く。
 */
function reportSwallowedFailure(
  options: ViewDeliveryOptions,
  place: "socket-message" | "socket-connection" | "http-server-error",
  error: unknown,
): void {
  options.diagnosticLog.append([
    swallowedFailureFootprint(options.now(), { feature: "view-server", place }, error),
  ])
}

/** 開いているタブに取り直しを押す。セッションの状態は動かないので、セッションの管理を通さない。 */
function pushRefresh(
  viewers: ReadonlySet<(frame: ServerFrame) => void>,
  target: RefreshTarget,
): void {
  for (const send of viewers) {
    send({ type: "refresh", target })
  }
}

function unavailableContextUsage(): Promise<ContextUsageReport> {
  return Promise.resolve(UNAVAILABLE_CONTEXT_USAGE)
}

function unavailablePlanUsage(): Promise<PlanUsageReport> {
  return Promise.resolve(UNAVAILABLE_PLAN_USAGE)
}

function noTasksToRefresh(): Promise<void> {
  return Promise.resolve()
}

function unavailableSessionDigest(): Promise<SessionDigest> {
  return Promise.resolve(UNAVAILABLE_SESSION_DIGEST)
}
