// 起動の段取り。
// 前提を確かめる → 組み立てる → 所在の権利を得る → ビューを配る → 終了を登録して所在を出す → 保存した件を戻す、の順を並べるのがここの仕事。

import process from "node:process"

import { createServerClock } from "./server/adapter/local-time.ts"
import { sweepHomeTempFiles } from "./server/adapter/tsukumo-home.ts"
import type { Config } from "./server/core/config.ts"
import { readHeadSha } from "./server/repository/adapter/change-count.ts"
import type { PredecessorChannel } from "./server/resident/adapter/predecessor-channel.ts"
import { readSavedSessions } from "./server/session/adapter/session-registry-file.ts"
import {
  adoptResidentPlace,
  developmentPlace,
  holdResidentPlace,
  type InstancePlace,
} from "./wiring/instance-place.ts"
import { wireServerHandover, withoutServerHandover } from "./wiring/server-handover.ts"
import { createServerShutdown } from "./wiring/server-shutdown.ts"
import { addSession, assembleSession, serveView } from "./wiring/session-addition.ts"
import { restoreResidentSessions } from "./wiring/session-restoration.ts"
import { assembleStartup, type StartupAssembly } from "./wiring/startup-assembly.ts"
import { checkStartupPrerequisites } from "./wiring/startup-prerequisite.ts"
import type { ViewListening } from "./wiring/view-delivery.ts"
import { registerExitAndOpenView } from "./wiring/view-opening.ts"

/** 環境変数ではなく、起動の仕方で決まるもの。 */
export type Launch =
  /** 打った端末の前面で、起動した cwd の1セッションを動かす。 */
  | {
      readonly kind: "development"
      /** tsukumo を起こしたディレクトリ。 */
      readonly cwd: string
      /** `src/browser/` の中身が変わったら Vite の開発サーバを差し込むか（`--dev`）。 */
      readonly devServer: boolean
      /** 専用のホームで動くときの、本体のホーム。セッションの占有を読むだけに使う。 */
      readonly baseHome?: string
    }
  /** 端末から切り離し、保存したセッションレジストリの件だけで始める。`cwd` は自分のチェックアウトの根。 */
  | {
      readonly kind: "resident"
      readonly cwd: string
      /** 動いている常駐のサーバから引き継ぐときの、そのサーバと話す口。 */
      readonly predecessor?: PredecessorChannel
    }

/**
 * 起動の段取りを順に進め、終了コードを返す。0 のときはビューサーバとセッションを残したまま
 * プロセスを生かし続けるので、呼び出し側は 0 以外のときだけ `process.exit` する。
 * 引き継ぐ途中で前のサーバが取りやめたときは投げる。
 */
export async function run(config: Config, launch: Launch): Promise<number> {
  const predecessor = launch.kind === "resident" ? launch.predecessor : undefined
  const checked = await checkStartupPrerequisites(config)
  if (checked.kind === "failed") {
    await predecessor?.reportFailure("起動の前提がそろわない")
    return 1
  }
  const { prerequisites } = checked

  sweepHomeTempFiles(createServerClock()())

  const headSha = readHeadSha(launch.cwd)
  const startup = assembleStartup(
    config,
    prerequisites,
    launch.kind === "development" ? { baseHome: launch.baseHome } : { residentCommit: headSha },
  )
  const place = await takePlace(launch, startup)
  if (place === undefined) {
    process.stderr.write("tsukumo: 同じホームで常駐のサーバがすでに動いている\n")
    return 1
  }
  const sessionAssembly = assembleSession(
    config,
    startup,
    { cwd: launch.cwd, inheritedEnv: config.inheritedEnv },
    prerequisites.plugins,
  )
  const listening: ViewListening =
    predecessor === undefined
      ? { kind: "resolve", portResolution: prerequisites.portResolution }
      : {
          kind: "inherited",
          token: await predecessor.adoptToken(),
          takeListener: predecessor.takeListener,
        }

  if (launch.kind === "resident") {
    // 待ち受けたあとに塞ぐと、最初の一覧が0件になり、開いていたタブが会話の画面を消す。
    const saved = readSavedSessions()
    startup.sessions.reserve(saved)
    startup.worktree.noteSavedSessions(saved.map(({ cwd }) => cwd))
  }
  const handover =
    launch.kind === "resident"
      ? wireServerHandover({ config, startup, checkoutRoot: launch.cwd, place })
      : withoutServerHandover()
  const shutdown = createServerShutdown({ startup, place, stopSavingRegistry: handover.stop })
  const view = await serveView({
    config,
    startup,
    sessionAssembly,
    prerequisites,
    listening,
    shutdown,
    handover,
    devServer: launch.kind === "development" && launch.devServer,
  })
  if (view.kind === "failed") {
    process.stderr.write(`tsukumo: ビューを配れない: ${view.reason}\n`)
    await predecessor?.reportFailure("ビューを配れない")
    return 1
  }
  predecessor?.reportListening()
  if (launch.kind === "development") {
    await addSession(config, startup, sessionAssembly, prerequisites.plugins, view)
  }

  await registerExitAndOpenView({
    config,
    startup,
    shutdown,
    headSha,
    place,
    placeVacated: predecessor?.predecessorEnd() ?? Promise.resolve(),
    view,
    opensView: launch.kind === "development" && config.openView,
  })
  if (launch.kind === "resident") {
    await restoreResidentSessions({ config, startup, plugins: prerequisites.plugins, view })
  }
  return 0
}

/** 常駐のサーバが同じホームですでに動いていれば undefined。 */
function takePlace(launch: Launch, startup: StartupAssembly): Promise<InstancePlace | undefined> {
  switch (launch.kind) {
    case "development":
      return Promise.resolve(
        developmentPlace({
          cwd: launch.cwd,
          devServer: launch.devServer,
          reportFailure: (error) => {
            startup.reportFailure(
              { feature: "view-server", place: "instance-location-write" },
              error,
            )
          },
        }),
      )
    case "resident":
      return launch.predecessor === undefined
        ? holdResidentPlace()
        : Promise.resolve(adoptResidentPlace())
  }
}
