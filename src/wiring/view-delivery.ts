// ビューの配信。
// ブラウザ側の配り方（組み立て済みの対か、Vite の開発サーバか）と、開いているタブを持ち、`127.0.0.1` のサーバ・`/ws`・開発サーバを1つに束ねる。
// 可変なのは「開発サーバの状態」「開いているタブ」の2つで、どちらもこのファイルの外へ出ない。

import type { IncomingMessage, Server } from "node:http"
import process from "node:process"

import type { ResolvedViewPort } from "../server/core/view-port.ts"
import type { DiagnosticLog } from "../server/diagnostic/core/diagnostic.ts"
import type { ReportImageShelf } from "../server/report/core/image/report-image-shelf.ts"
import type { ReceiveResidentRequest } from "../server/resident/core/resident-request.ts"
import type { PromptImageShelf } from "../server/session-driver/core/prompt-image-shelf.ts"
import { readRememberedGearPreferences } from "../server/session/adapter/remembered-default.ts"
import { subscribeSessionOverviews } from "../server/session/core/session-overview-subscription.ts"
import type { SessionRegistryCommands } from "../server/session/core/session-registry-command.ts"
import type { SessionRegistry } from "../server/session/core/session-registry.ts"
import type { TaskIntakeQueue } from "../server/task-intake/core/task-intake-queue.ts"
import type { UiBundle } from "../server/view-server/adapter/build/bundle.ts"
import { watchSource } from "../server/view-server/adapter/build/source-watch.ts"
import {
  browserSourceDir,
  readSourcePair,
  startUiDevServer,
  type UiDevServer,
} from "../server/view-server/adapter/build/ui-dev-server.ts"
import { endpointAt } from "../server/view-server/adapter/rpc/session-endpoint.ts"
import { attachSessionSocket } from "../server/view-server/adapter/rpc/session-socket.ts"
import type {
  FindArchivedReportImage,
  ServeCharacterAsset,
  ServeItemAsset,
  ViewUi,
} from "../server/view-server/adapter/server-port.ts"
import {
  createStartupToken,
  startViewServer,
  type ViewListenTarget,
  type ViewServer,
} from "../server/view-server/adapter/server.ts"
import {
  startOnResolvedPort,
  type ViewPortStartResult,
} from "../server/view-server/core/port-resolution.ts"
import {
  type SourcePair,
  stepUiDevServerLifecycle,
  type UiDevServerEffect,
  type UiDevServerEvent,
  type UiDevServerLifecycle,
} from "../server/view-server/core/ui-dev-server-lifecycle.ts"
import { swallowedFailureFootprint } from "../shared/diagnostic/swallowed-failure.ts"
import type { RefreshTarget, ServerFrame } from "../shared/frame.ts"
import { UNAVAILABLE_SESSION_DIGEST } from "../shared/session/session-digest.ts"
import type { SessionOverviewChange } from "../shared/session/session-overview.ts"
import { UNAVAILABLE_CONTEXT_USAGE } from "../shared/usage/context-usage.ts"
import { UNAVAILABLE_PLAN_USAGE } from "../shared/usage/plan-usage.ts"
import { createRpcRouter, createServerRouter, type RpcRouterPorts } from "./router.ts"
import type { SessionReadPorts, StartedSession } from "./session-start.ts"

/** 待ち受け方。前のサーバから継ぐときは、起動トークンもポートも前のまま使う。 */
export type ViewListening =
  | {
      readonly kind: "resolve"
      /** どのポートで試すか（決めるのは `resolveViewPort`）。 */
      readonly portResolution: ResolvedViewPort
    }
  | ({ readonly token: string } & Extract<ViewListenTarget, { readonly kind: "inherited" }>)

export type ViewDeliveryOptions = {
  readonly listening: ViewListening
  /**
   * 起動のときに読んだブラウザ側の1組（`dist/browser/` に置いてあるもの）。
   * `--dev` でも開発サーバを起こすまではこれを配り、サーバ側のソースが変わったらこれへ戻る。
   */
  readonly bundle: UiBundle
  /** `/item/<file>` に配る1件の出どころ。 */
  readonly serveItemAsset: ServeItemAsset
  /** 購読・コマンド・読み取りを番号で渡す先と、概況とキャラクターの素材の元。配り始めたあとに加わった件にも届く。 */
  readonly sessions: SessionRegistry<StartedSession>
  /** レジストリを変える頼みの受け手を作る。加える件はビューの URL から起こすので、配り始めてから呼ぶ。 */
  readonly receiversOf: (view: ServedView) => {
    readonly sessionRegistry: SessionRegistryCommands
    readonly receiveResidentRequest: ReceiveResidentRequest
    readonly taskIntake: TaskIntakeQueue
  }
  /** セッションが1件も無いあいだに `/rpc` が答える読み口。 */
  readonly sessionlessRpc: Omit<RpcRouterPorts, keyof SessionReadPorts>
  /**
   * 依頼に添えた画像の原寸の格納先（`/prompt-image/<id>` に配る原寸の出どころ）。
   * ここは引くだけで、置くのと捨てるのはセッションの側。
   */
  readonly promptImageShelf: PromptImageShelf
  /** `image` の部品の画像の格納先（`/report-image/` に配る画像の出どころ）。ここは引くだけ。 */
  readonly reportImageShelf: ReportImageShelf
  /** `/report-archive-image/` に配る、保存した最終レポートの画像の引き口。 */
  readonly findArchivedReportImage: FindArchivedReportImage
  /** 診断ログの口。 */
  readonly diagnosticLog: DiagnosticLog
  /** 診断ログに書き、概況を組むときの「いま」を読む時計。 */
  readonly now: () => number
  /** `src/browser/` の中身が変わったら Vite の開発サーバを起こし、以後の保存を HMR で当てるか（`--dev`）。 */
  readonly devServer: boolean
}

/** 配り始めたビュー。 */
export type ServedView = {
  /** 利用者が開く URL（起動トークン付き）。タブを開き直すときもこれをそのまま使う。 */
  readonly url: string
  /** 実際に待ち受けているポート。 */
  readonly port: number
  /** いま繋がっているページがあるか。 */
  readonly hasConnectedPage: () => boolean
  readonly token: string
  /** 後継のサーバへ渡す、待ち受けのハンドルの持ち主。 */
  readonly listener: Server
  /** 待ち受けを放し、開いている接続を切る。 */
  readonly close: () => void
}

/** 配り始めた結果。失敗は起動時の前提不足なので、理由だけを返して呼び出し側が即時終了する。 */
export type ViewDeliveryResult =
  | ({ readonly kind: "ok" } & ServedView)
  | { readonly kind: "failed"; readonly reason: string }

/**
 * ビューを配り始める。
 * セッションがまだ無くても配る。
 * 先に配れることを確かめてから起こすので、ポートが取れずに終わるときに claude の子プロセスを残さない。
 */
export async function startViewDelivery(options: ViewDeliveryOptions): Promise<ViewDeliveryResult> {
  // ビューサーバ（`/prompt-image`・`/rpc`）と WebSocket が同じ1つを見る。
  const { listening } = options
  const token = listening.kind === "inherited" ? listening.token : createStartupToken()
  // 開いているタブ。
  // セッションのイベントとは別に押したいもの（`refresh`）があるので、購読をセッションに渡すついでにここでも持つ。
  const viewers = new Set<(frame: ServerFrame) => void>()
  // 繋がっているページ。概況は1件も無くても購読されるので、`viewers` に出ないページも数えられる。
  const pages = new Set<(change: SessionOverviewChange) => void>()
  const uiDelivery = options.devServer
    ? deliverUiWithLazyDevServer(options.bundle, viewers)
    : deliverBundledUi(options.bundle)
  const residentReceiver = Promise.withResolvers<ReceiveResidentRequest>()

  const started = await startListening(listening, (target) =>
    startViewServer(target, {
      ui: uiDelivery.ui,
      serveCharacterAsset: serveCharacterAssetFrom(options.sessions),
      serveItemAsset: options.serveItemAsset,
      findPromptImage: (id) => options.promptImageShelf.find(id),
      findReportImage: (toolUseId, path) => options.reportImageShelf.find(toolUseId, path),
      findArchivedReportImage: options.findArchivedReportImage,
      sessions: options.sessions,
      sessionlessRpcRouter: createRpcRouter({
        ...options.sessionlessRpc,
        refreshTasks: () => Promise.resolve(),
        readContextUsage: () => Promise.resolve(UNAVAILABLE_CONTEXT_USAGE),
        readPlanUsage: () => Promise.resolve(UNAVAILABLE_PLAN_USAGE),
        readSessionDigest: () => Promise.resolve(UNAVAILABLE_SESSION_DIGEST),
      }),
      receiveResidentRequest: async (request) => (await residentReceiver.promise)(request),
      token,
      onRuntimeError: (error) => reportSwallowedFailure(options, "http-server-error", error),
      readGearPreferences: () => readRememberedGearPreferences(),
    }),
  )
  if (started.kind === "failed") {
    return { kind: "failed", reason: started.reason }
  }
  const server = started.server
  const view: ServedView = {
    url: `${server.layoutUrl}?t=${token}`,
    port: server.port,
    hasConnectedPage: () => pages.size > 0,
    token,
    listener: server.httpServer,
    close: () => {
      // 接続を先に切ると、繋ぎ直したページをまた受ける。upgrade 済みの接続は `closeAllConnections` では切れない。
      server.httpServer.close()
      socket.close()
      server.httpServer.closeAllConnections()
    },
  }
  uiDelivery.startWatching(server.httpServer)
  const receivers = options.receiversOf(view)
  residentReceiver.resolve(receivers.receiveResidentRequest)

  const socket = attachSessionSocket({
    httpServer: server.httpServer,
    token,
    origin: new URL(server.layoutUrl).origin,
    onMessageFailure: (error) => reportSwallowedFailure(options, "socket-message", error),
    onConnectionError: (error) => reportSwallowedFailure(options, "socket-connection", error),
    serverRouter: createServerRouter({
      subscriptionOf: (slot) => {
        const session = endpointAt(options.sessions, slot)
        return session === undefined
          ? undefined
          : (send) => {
              viewers.add(send)
              const unsubscribe = session.manager.subscribe(send)
              return () => {
                viewers.delete(send)
                unsubscribe()
              }
            }
      },
      subscribeOverviews: (send) => {
        pages.add(send)
        const unsubscribe = subscribeSessionOverviews(options, send)
        return () => {
          pages.delete(send)
          unsubscribe()
        }
      },
      sessionRegistry: receivers.sessionRegistry,
      taskIntake: receivers.taskIntake,
    }),
    sessions: options.sessions,
    yieldsUpgrade: uiDelivery.yieldsUpgrade,
  })

  return { kind: "ok", ...view }
}

async function startListening(
  listening: ViewListening,
  start: (target: ViewListenTarget) => Promise<ViewServer>,
): Promise<ViewPortStartResult<ViewServer>> {
  if (listening.kind === "resolve") {
    return startOnResolvedPort(listening.portResolution, (port) => start({ kind: "port", port }))
  }
  try {
    return { kind: "ok", server: await start(listening) }
  } catch (error) {
    return { kind: "failed", reason: describeError(error) }
  }
}

/**
 * 全件のキャラクターから素材を引く。`cwd` の違う件は、同じ名前で中身の違うパックを出していることがある。
 * 要求の版と一致する件を優先し、無ければ並びの先の件の素材を配る。
 */
function serveCharacterAssetFrom(sessions: SessionRegistry<StartedSession>): ServeCharacterAsset {
  return (location, version) => {
    const files = sessions
      .entries()
      .flatMap(({ entry }) => entry.serveCharacterAsset(location, version) ?? [])
    return files.find((file) => file.versioned) ?? files[0]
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
