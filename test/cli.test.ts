import { randomInt } from "node:crypto"
import { mkdirSync, readdirSync, writeFileSync } from "node:fs"
import { createServer as createNetServer, type Server as NetServer } from "node:net"
import { basename, join } from "node:path"

import { describe, expect, it } from "vitest"

import { REPOSITORY_ROOT } from "../scripts/shared/repository-root.ts"
import { ENV_NAMES } from "../src/server/core/config.ts"
import { MAX_PORT_NUMBER } from "../src/server/core/view-port.ts"
import { VIEW_PORT_FALLBACK_ATTEMPTS } from "../src/server/view-server/core/port-resolution.ts"
import { closeNetServer, listenOnEphemeralPort, portOf } from "./fixture/net-server.ts"
import { runSubprocess, type SubprocessResult } from "./fixture/subprocess.ts"
import { useTempDir } from "./fixture/temp-dir.ts"

// このファイルは CLI を起動しきらないものだけを扱う。
// 起動経路が transcript の追従から SDK のセッションドライバへ変わり、CLI を最後まで
// 起動すると Claude Code の子プロセスが立ち上がるようになった。テストから実際のセッションを
// 起こすわけにはいかないので、起動の前提チェックで終わるところまでをここで守る。
//
// 追従・状態ファイル・立ち絵のフォールバック・ビューの中身を端から端まで見ていたテストは、
// この変更で対象そのものが無くなった。振る舞い自体は、メインビューの部品・Markdown の変換・
// 配信と WebSocket の経路・キャラクターパックの解釈・SDK イベントの変換のそれぞれのテストが守っている。
// 実際に画面に出ているかは目視で確かめる（docs/architecture/testing.md「手で確かめること」）。

const ENTRY = new URL("../src/cli.ts", import.meta.url).pathname

/**
 * CLI が読む環境変数（名前は `readConfig` が持つ）。引き継がずに落とす
 * ——tsukumo が起こした claude の中でテストを走らせると、その tsukumo 自身の設定が spawn 先へ
 * 漏れて結果が変わる（`TSUKUMO_VIEW_PORT` を渡して起こした環境では、既定ポートを前提にした
 * 下のテストが「明示指定」の経路に落ちて20秒待たされた）。渡すのは各テストが明示した分だけ。
 */
const CLI_ENV_NAMES: ReadonlySet<string> = new Set([
  ENV_NAMES.viewPort.name,
  ENV_NAMES.viewPortFallbackBase.name,
  ENV_NAMES.character.name,
  ENV_NAMES.openView.name,
  ENV_NAMES.driver.name,
  ENV_NAMES.fakeScene.name,
  ENV_NAMES.fakeSession.name,
])

const dir = useTempDir("cli")

/** ホームは、`env` で差し替えないかぎりテストごとの一時ディレクトリ。 */
function runCliToExit(
  args: readonly string[],
  env: Readonly<Record<string, string>>,
): Promise<SubprocessResult> {
  const inherited = Object.entries(process.env).flatMap(([key, value]) =>
    value === undefined || CLI_ENV_NAMES.has(key) ? [] : [[key, value] as const],
  )

  return runSubprocess("node", [ENTRY, ...args], {
    env: { ...Object.fromEntries(inherited), [ENV_NAMES.home.name]: dir(), ...env },
  })
}

/** 指定したポートを塞ぐ。既に塞がっている（例: 常駐している 7327 番）ときはそのまま無視する。 */
function listenOnPortIfFree(port: number): Promise<NetServer | undefined> {
  return new Promise((resolve) => {
    const server = createNetServer()
    server.on("error", () => resolve(undefined))
    server.listen(port, "127.0.0.1", () => resolve(server))
  })
}

/** {@link holdFallbackBand} が帯を選び直す回数の上限。 */
const MAX_BAND_PICKS = 10

/** IANA の動的ポートの下端（macOS の net.inet.ip.portrange.first と同じ）。 */
const DYNAMIC_PORT_FIRST = 49152

/**
 * `VIEW_PORT_FALLBACK_ATTEMPTS` 個の連続したポートをすべて自分で握った私的な帯を返す。
 * 起点は動的ポートの範囲から乱数で選び、実際の `DEFAULT_VIEW_PORT`（7327〜）は使わない。
 * OS に listen(0) で選ばせると、同時に選ばせた他のプロセスと連番になり、
 * 選び直しても1つずれた帯を踏み続けて上限を使い切る。
 * よそが1つでも握っていた帯は手放して選び直す——よその握りはテストの途中で離されうるので、
 * 「塞がっている」の前提にならない。
 */
async function holdFallbackBand(): Promise<{
  readonly anchor: number
  readonly blockers: readonly NetServer[]
}> {
  for (let pick = 0; pick < MAX_BAND_PICKS; pick++) {
    const anchor = randomInt(DYNAMIC_PORT_FIRST, MAX_PORT_NUMBER - VIEW_PORT_FALLBACK_ATTEMPTS + 2)
    const held = await Promise.all(
      Array.from({ length: VIEW_PORT_FALLBACK_ATTEMPTS }, (_, i) => listenOnPortIfFree(anchor + i)),
    )
    const blockers = held.filter((server): server is NetServer => server !== undefined)
    if (blockers.length === VIEW_PORT_FALLBACK_ATTEMPTS) {
      return { anchor, blockers }
    }
    await Promise.all(blockers.map(closeNetServer))
  }
  throw new Error(`連続した ${String(VIEW_PORT_FALLBACK_ATTEMPTS)} 個の空きポートを握れない`)
}

describe("tsukumo CLI", () => {
  it("ポート番号として読めない設定のとき、理由を伝えて終了コード1で終わる", async () => {
    const result = await runCliToExit([], { TSUKUMO_VIEW_PORT: "ぜんぶ" })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("TSUKUMO_VIEW_PORT")
  })

  it("--help で使い方を表示して終了コード0で終わる（セッションは起こさない）", async () => {
    const result = await runCliToExit(["--help"], { TSUKUMO_VIEW_PORT: "0" })

    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain("使い方:")
  })

  it("fake driver で TSUKUMO_FAKE_SESSION のファイルを読めないとき、そのパスを理由に添えて終了コード1で終わる", async () => {
    const missing = "/nonexistent/tsukumo-fake-session.json"
    const result = await runCliToExit([], {
      TSUKUMO_VIEW_PORT: "0",
      TSUKUMO_DRIVER: "fake",
      TSUKUMO_FAKE_SESSION: missing,
    })

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain(`疑似セッションを読めない: ファイルを読めない（${missing}）`)
  })

  it("開発用のインスタンスで --stop を打つと、止め方を案内して終了コード1で終わる", async () => {
    const result = await runCliToExit(["--stop"], {})

    expect(result.exitCode).toBe(1)
    expect(result.stderr).toContain("scripts/runtime/stop.ts")
  })

  it("ホームを渡さない開発用のインスタンスは、本体のホームの dev/ の下に設定を写した専用のホームで動く", async () => {
    const baseHome = join(dir(), ".tsukumo")
    mkdirSync(baseHome)
    writeFileSync(join(baseHome, "state.json"), "{}")

    await runCliToExit([], {
      HOME: dir(),
      TSUKUMO_HOME: "",
      TSUKUMO_DRIVER: "fake",
      TSUKUMO_FAKE_SESSION: "/nonexistent/tsukumo-fake-session.json",
    })

    expect(readdirSync(baseHome).toSorted()).toEqual(["dev", "state.json"])
    expect(readdirSync(join(baseHome, "dev", basename(REPOSITORY_ROOT)))).toEqual(["state.json"])
  })

  // 以下の2つは「起動時の前提チェックで終わる」経路のまま安全に確かめられる。
  // 明示指定は失敗してもずらさないので必ず終了コード1（セッションは起こらない）。
  // 全滅も必ず終了コード1（ずらす先が無いのでどのみち起こらない）。
  // 「既定ポートが塞がっていて、ずらした先で実際に listen できる」経路だけは、成功すると
  // 本物のセッション（claude の子プロセス）が起きてしまうため、ここでは確かめない
  // （手元での目視確認に譲る。AGENTS.md「テスト方針」）。

  it("TSUKUMO_VIEW_PORT で明示したポートが塞がっていると、ずらさず終了コード1で終わる", async () => {
    const blocker = await listenOnEphemeralPort()
    try {
      const blockedPort = portOf(blocker)
      const result = await runCliToExit([], { TSUKUMO_VIEW_PORT: String(blockedPort) })

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain("ビューを配れない")
    } finally {
      await closeNetServer(blocker)
    }
  })

  it("既定ポートから上限まで全部塞がっていると、試した範囲を伝えて終了コード1で終わる", async () => {
    // 実際の既定の帯はほかの作業ツリーの tsukumo やテストと共有なので塞がない（ポートは
    // 作業ツリーで分かれない）。TSUKUMO_VIEW_PORT_FALLBACK_BASE で起点を私的な帯へずらす。
    const { anchor, blockers } = await holdFallbackBand()
    try {
      const result = await runCliToExit([], { TSUKUMO_VIEW_PORT_FALLBACK_BASE: String(anchor) })

      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain(String(anchor))
      expect(result.stderr).toContain(String(anchor + VIEW_PORT_FALLBACK_ATTEMPTS - 1))
    } finally {
      for (const server of blockers) {
        await closeNetServer(server)
      }
    }
  }, 20_000)
})
