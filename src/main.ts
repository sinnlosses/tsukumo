// 起動の段取り。
// 前提を確かめる → 組み立てる → 所在の権利を得る → ビューを配る → 終了を登録して所在を出す、の順を並べるのがここの仕事。

import process from "node:process"

import { createServerClock } from "./server/adapter/local-time.ts"
import { sweepHomeTempFiles } from "./server/adapter/tsukumo-home.ts"
import type { Config } from "./server/core/config.ts"
import { developmentPlace, holdResidentPlace, type InstancePlace } from "./wiring/instance-place.ts"
import { createServerShutdown } from "./wiring/server-shutdown.ts"
import { addSession, assembleSession, serveView } from "./wiring/session-addition.ts"
import { assembleStartup, type StartupAssembly } from "./wiring/startup-assembly.ts"
import { checkStartupPrerequisites } from "./wiring/startup-prerequisite.ts"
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
  /** 端末から切り離し、セッションを0件で始める。`cwd` は自分のチェックアウトの根。 */
  | { readonly kind: "resident"; readonly cwd: string }

/**
 * 起動の段取りを順に進め、終了コードを返す。0 のときはビューサーバとセッションを残したまま
 * プロセスを生かし続けるので、呼び出し側は 0 以外のときだけ `process.exit` する。
 */
export async function run(config: Config, launch: Launch): Promise<number> {
  const checked = await checkStartupPrerequisites(config)
  if (checked.kind === "failed") {
    return 1
  }
  const { prerequisites } = checked

  sweepHomeTempFiles(createServerClock()())

  const startup = assembleStartup(
    config,
    prerequisites,
    launch.kind === "development" ? launch.baseHome : undefined,
  )
  const place = await takePlace(launch, config, startup)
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

  const shutdown = createServerShutdown({ startup, place })
  const view = await serveView({
    config,
    startup,
    sessionAssembly,
    prerequisites,
    shutdown,
    devServer: launch.kind === "development" && launch.devServer,
  })
  if (view.kind === "failed") {
    process.stderr.write(`tsukumo: ビューを配れない: ${view.reason}\n`)
    return 1
  }
  if (launch.kind === "development") {
    await addSession(config, startup, sessionAssembly, prerequisites.plugins, view)
  }

  await registerExitAndOpenView({
    config,
    startup,
    shutdown,
    headSha: sessionAssembly.headSha,
    place,
    view,
    opensView: launch.kind === "development" && config.openView,
  })
  return 0
}

/** 常駐のサーバが同じホームですでに動いていれば undefined。 */
function takePlace(
  launch: Launch,
  config: Config,
  startup: StartupAssembly,
): Promise<InstancePlace | undefined> {
  switch (launch.kind) {
    case "development":
      return Promise.resolve(
        developmentPlace({
          cwd: launch.cwd,
          devServer: launch.devServer,
          driver: config.driver.kind,
          reportFailure: (error) => {
            startup.reportFailure(
              { feature: "view-server", place: "instance-location-write" },
              error,
            )
          },
        }),
      )
    case "resident":
      return holdResidentPlace()
  }
}
