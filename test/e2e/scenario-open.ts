// E2E の足場のうち、tsukumo を起こしてページを開き、シナリオに渡す部屋を組み立てる部分。
// 形の正典は `docs/architecture/testing.md`「E2E の走らせ方」「E2E の成果物と再現」。
//
// 成果物に入るのは疑似セッション（`fixture/fake-session/`）の手書きの会話だけ。
// 起動トークンと絶対パスは置き換えてから書く。

import { mkdirSync, rmSync } from "node:fs"
import path from "node:path"

import type { Browser, Locator, Page } from "playwright-core"

import { waitForViewUrl } from "../../scripts/shared/fake-tsukumo-process.ts"
import { addOpenedSessions } from "../../scripts/shared/session-addition.ts"
import { PROTOCOL_VERSION } from "../../src/shared/frame.ts"
import { writeBeadsConfig } from "../fixture/beads-repository.ts"
import { ANNOUNCED_LOG, RECORD_ANNOUNCEMENTS_SCRIPT } from "./announcement-record.ts"
import {
  ArtifactMismatchError,
  type ArtifactKind,
  assertNoMessagesExpected,
  assertNoWholeDomExpected,
  matchArtifact,
  matchPickedArtifact,
  OUTPUT_ROOT,
  REPOSITORY_ROOT,
  TRACE_ROOT,
  UPDATE_EXPECTED,
  writeArtifact,
} from "./artifact.ts"
import { type DomRootName, namedDomTreeScript, settledDom } from "./dom-tree.ts"
import { FIXED_INSTANT, installFixedClock, TIME_ZONE } from "./fixed-clock.ts"
import {
  asRecord,
  collapseCommandCatalog,
  collapsePartialUtterances,
  recordMessages,
  recordResponses,
} from "./message-record.ts"
import { VIEWPORTS } from "./scenario-viewport.ts"
import {
  advanceClockUntilVisible,
  countedBefore,
  nextAnimationFrame,
  type ResponseBaseline,
} from "./scenario-wait.ts"
import { sceneProgress, waitForQuietPoint } from "./scene-schedule.ts"

/** 初回の説明を見たあとの状態を既定にして、ほかの期待値を揺らさない。 */
const SEEN_FIRST_NOTES_SCRIPT = `(() => {
  const key = "tsukumo-first-note-seen:v1"
  if (localStorage.getItem(key) === null) {
    localStorage.setItem(key, JSON.stringify(["inquiry-terms", "report-terms"]))
  }
})()`

/** 会話の画面の寸法を測るシナリオが、サイドバーを畳んで始める（`useSessionSidebar` の畳みの鍵。1001px 以上では顔の列の 56px が残る）。 */
const FOLDED_SESSION_SIDEBAR_SCRIPT = `(() => {
  const key = "tsukumo-session-sidebar-folded"
  if (sessionStorage.getItem(key) === null) {
    sessionStorage.setItem(key, "true")
  }
})()`
import {
  type CwdFile,
  makeTempDirectory,
  type ServerSignal,
  signalTsukumo,
  spawnTsukumo,
  stopTsukumo,
  writeCwdFiles,
} from "./tsukumo-process.ts"

/** 前の実行の trace を掃除済みのシナリオ。同じシナリオの後の it が、落ちた it の trace を消さないようにする。 */
const clearedTraceScenarios = new Set<string>()

/** 起こした tsukumo が URL を出すまで待つ上限（ミリ秒）。 */
const LAUNCH_TIMEOUT_MS = 15_000

export type ScenarioOptions = {
  /** 成果物と期待値のファイル名（`<シナリオ>.dom.json` など）。 */
  readonly scenario: string
  /** 疑似セッションの場面の名前（`TSUKUMO_FAKE_SCENE`）。名指ししないときは `none`。 */
  readonly scene: string
  /** ページを開く前に加えるセッションの場面。書いた順に2件目から並ぶ。ページに描くのは1件目。 */
  readonly laterScenes?: readonly string[]
  /** セッションのサイドバーを並べたまま始める。既定は畳んで始める。 */
  readonly showsSessionSidebar?: boolean
  readonly viewport: keyof typeof VIEWPORTS
  /** 起こす tsukumo の `TSUKUMO_TW`（`tw` の代わりに起こす実行ファイルの絶対パス）。 */
  readonly twCommand?: string
  /** `*.dom.json` に写す部分木の名前の並び（`docs/architecture/testing.md`「E2E の期待値の範囲」）。 */
  readonly domRoots: readonly DomRootName[]
  /** 起こす前に cwd へ置くファイル（cwd からの相対パスと中身の並び）。手元の画像など、場面が指すファイル。 */
  readonly cwdFiles?: readonly CwdFile[]
  /** 触る画面の文脈にする（`hasTouch: true`。`(pointer: coarse)` が真になる）。 */
  readonly touch?: boolean
  /**
   * ページを開く前に掛ける細工（画像の応答を止める `page.route` など）。場面の手より先に要るもの。
   * 開いたあとに掛けると、最初の静かな区切りから次の手までの間合いの検査に掛かる。
   */
  readonly preparePage?: (page: Page) => Promise<void>
}

/** サイドバーの使用量の3つ（コンテキスト・5時間・7日）の口の `title`。 */
const USAGE_GAUGE_TITLES = ["コンテキスト", "5時間", "7日"] as const

/**
 * 起こして開いた1件。シナリオはこれに対して待ち・操作・判定を行う。
 * 渡した時点で、`opening` と名指しの場面の予定のうち最初の静かな区切り（`QUIET_GAP_MS`）までの手は届いている。
 */
export type ScenarioRoom = {
  /**
   * 場面の手を何も待たずに取り出すと、渡した時点（最初の静かな区切り）から場面の予定の次の手まで
   * 触り終える間合いがあることを確かめる（`SceneProgress.assertRoomToAct`）。
   * 場面の手を待つ前に要る細工は `ScenarioOptions.preparePage` で渡す。
   */
  readonly page: Page
  /**
   * 起こした tsukumo の cwd（`realpath` を通した絶対パス）。cwd の課題のファイルを読む
   * タスクの一覧のように、疑似セッションの場面ではなく cwd の中身そのものが元になるシナリオ
   * だけがここへ書き足す（`FAKE_BEADS_ISSUES_PATH`・`git init` など）。書き足すのは `open` が部屋を渡したあとにする。
   * 場面が指す画像のように起こす前に要るものは、書き足さず `ScenarioOptions.cwdFiles` で渡す。
   * 起こす前や繋がる前に用意すると、最初の見回りが `hello` に畳まれてしまい、
   * 変化を捕まえる `waitForEvent` の的が無くなる（docs/architecture/testing.md「E2E の走らせ方」）。
   */
  readonly cwd: string
  /**
   * 起こした tsukumo の `TSUKUMO_HOME`（`realpath` を通した絶対パス。テストが終わると消える）。
   * 別のウィンドウの tsukumo の占有ファイルのように、ホームの中身そのものが元になるシナリオだけがここへ書き足す。
   * 書き足すのは `open` が部屋を渡したあとにする。
   */
  readonly home: string
  /** 起こした tsukumo の `HOME`（`realpath` を通した絶対パス。テストが終わると消える）。 */
  readonly userHome: string
  /** 起こした tsukumo のプロセスグループに合図を送る。止めたままでも、終わらせたあとでも、後始末は終わらせる。 */
  readonly signalServer: (signal: ServerSignal) => void
  /**
   * 凍らせた時計を `elapsedMs` 進めて生存確認を起こし、その応答がページに届くまで待つ。
   * 進める間に生存確認がちょうど1回起きる幅を渡す。サーバが止まっている間は使えない。
   */
  readonly runClockThroughPing: (elapsedMs: number) => Promise<void>
  /**
   * WebSocket で `kind` のイベントが `occurrence` 回目（既定1回目）届くまで待つ（場面が流れ
   * 終わるのを時間で待たない）。同じ `kind` が場面の中で複数回流れる場合（`turn-finished` が
   * 続きのターンのたびに来るなど）に、狙った回目まで進める口。
   * 届いたあと描画のフレームを1つ待ち、ページが rAF で束ねて渡したイベントが姿に入ってから返す。
   */
  readonly waitForEvent: (kind: string, occurrence?: number) => Promise<void>
  /**
   * `tasks-changed` が、一覧（`tasks.kind === "known"`）に `ids` をすべて含む1件まで待つ。
   * 一覧は Beads の ID を表示の形（大文字）にして載せるので、大文字小文字を無視して突き合わせる。
   * 課題のファイルを置く前の見回りは `unknown` を返しうるので、
   * `waitForEvent("tasks-changed")`（既定 occurrence=1）は狙いの一覧より前の1件で抜けうる。
   * 課題を置く足場はこちらを使う。
   */
  readonly waitForTasksContaining: (ids: readonly string[]) => Promise<void>
  /**
   * 手続き（`/rpc`）の応答で届く値から描かれる `target` を、見えるまで待つ。
   * URL に `response` を含む応答が `baseline` の基準より1件増えるまで実時間で待ってから、
   * `target` が見えるまで凍らせた時計を進める（時計を進める回数には頼らない）。
   * 基準は `after-act`（`act` を実行する前の件数）か `all`（すでに届いた応答も数える）。
   */
  readonly revealAfterResponse: (
    target: Locator,
    options: { readonly response: string; readonly baseline: ResponseBaseline },
  ) => Promise<void>
  /**
   * `turn-finished` が `occurrence` 回目に届くまで待ち、サイドバーのコンテキストとプラン使用量の目盛りが
   * どちらもそのターンの後に取った値（`data-finished-turn-count` が `occurrence`）を出して取得中でなくなるまで、凍らせた時計を進める。
   * `occurrence` を終わったターンの数として読むので、`opening` と復元でターンを終わらせない場面に限る。
   */
  readonly revealUsageAfterTurn: (occurrence: number) => Promise<void>
  /** `pending-changed` の答え待ちに `id` の札が載るまで待つ（何回目の `pending-changed` かでは待たない）。 */
  readonly waitForPending: (id: string) => Promise<void>
  /**
   * ビューポートの大きさを変え、ビューポートの幅・高さが渡した値になるまで待つ。
   */
  readonly resize: (viewport: { readonly width: number; readonly height: number }) => Promise<void>
  /** 読み上げの領域（`[data-live-announcer]`）に、ページを開いてからいままでに挿入された文。 */
  readonly announced: () => Promise<readonly string[]>
  /**
   * ブラウザの時計を「凍らせた瞬間 + `elapsedMs`」で止め、DOM が落ち着くのを待ってから
   * 成果物を書き、DOM の構造だけを期待値と比べる（期待値が無ければ落とす。`E2E_UPDATE=1` なら書き直す）。
   * メッセージの列の期待値が残っていれば落とす（docs/architecture/testing.md「E2E の期待値の範囲」）。
   */
  readonly settleAndMatch: (elapsedMs: number) => Promise<void>
  /** `settleAndMatch` と同じく撮り、メッセージの列も期待値と比べる。 */
  readonly settleAndMatchWithMessages: (elapsedMs: number) => Promise<void>
  /**
   * `settleAndMatch` と同じく撮り、DOM の写しを手で書いた部分一致の期待値（`<シナリオ>.dom-pick.json`）に当てる。
   * 完全一致の DOM の期待値とメッセージの列の期待値が残っていれば落とす。
   */
  readonly settleAndMatchPicked: (elapsedMs: number) => Promise<void>
  /**
   * `settleAndMatchPicked` と同じく DOM を部分一致で当て、メッセージの列は完全一致で期待値と比べる。
   * 完全一致の DOM の期待値が残っていれば落とす。
   */
  readonly settleAndMatchPickedWithMessages: (elapsedMs: number) => Promise<void>
}

export async function openRoom(
  browser: Browser,
  options: ScenarioOptions,
  addCleanup: (cleanup: () => Promise<void>) => void,
  hasTestFailed: () => boolean,
): Promise<ScenarioRoom> {
  const home = makeTempDirectory("tsukumo-e2e-home-")
  const cwd = makeTempDirectory("tsukumo-e2e-cwd-")
  const userHome = makeTempDirectory("tsukumo-e2e-user-home-")
  addCleanup(() => {
    rmSync(home.real, { recursive: true, force: true })
    rmSync(cwd.real, { recursive: true, force: true })
    rmSync(userHome.real, { recursive: true, force: true })
    return Promise.resolve()
  })
  writeBeadsConfig(userHome.real)
  writeCwdFiles(cwd.real, options.cwdFiles ?? [])

  const laterScenes = options.laterScenes ?? []
  const child = spawnTsukumo(
    [options.scene, ...laterScenes].join(","),
    home.real,
    userHome.real,
    cwd.real,
    0,
    options.twCommand,
  )
  addCleanup(() => stopTsukumo(child))
  const viewUrl = await waitForViewUrl(child, home.real, LAUNCH_TIMEOUT_MS)
  await addOpenedSessions(viewUrl, laterScenes.length)
  const url = new URL(viewUrl)

  const context = await browser.newContext({
    viewport: VIEWPORTS[options.viewport],
    hasTouch: options.touch === true,
    deviceScaleFactor: 1,
    locale: "ja-JP",
    timezoneId: TIME_ZONE,
    reducedMotion: "reduce",
  })
  addCleanup(() => context.close())
  const tracePath = path.join(TRACE_ROOT, options.scenario, "trace.zip")
  if (!clearedTraceScenarios.has(options.scenario)) {
    clearedTraceScenarios.add(options.scenario)
    rmSync(path.dirname(tracePath), { recursive: true, force: true })
  }
  await context.tracing.start({ screenshots: true, snapshots: true })
  // context.close より先に走る（後から登録したものが先に走る）。
  addCleanup(() =>
    hasTestFailed() ? context.tracing.stop({ path: tracePath }) : context.tracing.stop(),
  )
  const page = await context.newPage()
  await installFixedClock(page)
  await page.addInitScript(RECORD_ANNOUNCEMENTS_SCRIPT)
  await page.addInitScript(SEEN_FIRST_NOTES_SCRIPT)
  if (options.showsSessionSidebar !== true) {
    await page.addInitScript(FOLDED_SESSION_SIDEBAR_SCRIPT)
  }

  const messages = recordMessages(page)
  const responses = recordResponses(page)
  await options.preparePage?.(page)
  await page.goto(viewUrl, { waitUntil: "domcontentloaded" })
  await waitForQuietPoint(messages, options.scene)

  const progress = sceneProgress(options.scene)
  /** 渡してからまだ何も待っていない（位置が渡した時点の静かな区切りのまま）。 */
  let waitedNothing = true

  const replacements: readonly (readonly [string, string])[] = [
    // 長いものから置き換える（一時のディレクトリは互いの前置きにならないが、根は短い）。
    ...[home, cwd].flatMap((dir) => [
      [dir.real, dir === home ? "<home>" : "<cwd>"] as const,
      [dir.given, dir === home ? "<home>" : "<cwd>"] as const,
    ]),
    [REPOSITORY_ROOT, "<root>"],
    [url.searchParams.get("t") ?? "<no-token>", "<token>"],
    // ポートは `ホスト:ポート` の形でだけ置き換える（数字だけで当てると本文の数に当たりうる）。
    [url.host, `${url.hostname}:<port>`],
    // 帯の主の字に出る作業ディレクトリの名前（一時ディレクトリの乱数が入る）。
    [path.basename(cwd.real), "<project>"],
    [`"protocolVersion": ${PROTOCOL_VERSION}`, '"protocolVersion": "<protocol-version>"'],
  ]

  const settleAndWrite = async (
    elapsedMs: number,
  ): Promise<{
    readonly texts: Readonly<Record<ArtifactKind, string>>
    readonly outDir: string
  }> => {
    progress.assertRoomToAct(options.scenario, "撮る")
    const outDir = path.join(OUTPUT_ROOT, options.scenario)
    mkdirSync(outDir, { recursive: true })
    // 撮る時刻へ進める前に、ターンの終わりに始まった取り直しを済ませる。
    // 済むのが進める前か後かで、取れた時刻（プラン使用量の「10:00 時点」など）が揺れる。
    await messages.waitForAnswers()
    await settledDom(page, options.scenario, outDir)
    await page.clock.pauseAt(Temporal.Instant.from(FIXED_INSTANT).epochMilliseconds + elapsedMs)
    await settledDom(page, options.scenario, outDir)
    const dom = await page.evaluate(namedDomTreeScript(options.domRoots))
    if (UPDATE_EXPECTED) {
      await page.screenshot({ path: path.join(outDir, `${options.scenario}.png`) })
    }
    // 両方を書いてから比べる（先の比べで落ちると、記録に前の回の成果物が混ざる）。
    const texts = {
      dom: writeArtifact(options.scenario, "dom", dom, replacements, outDir),
      messages: writeArtifact(
        options.scenario,
        "messages",
        collapsePartialUtterances(collapseCommandCatalog(messages.list())),
        replacements,
        outDir,
      ),
    } satisfies Record<ArtifactKind, string>
    return { texts, outDir }
  }

  return {
    get page() {
      if (waitedNothing) {
        progress.assertRoomToAct(options.scenario, "何も待たずに page を取り出した")
      }
      return page
    },
    cwd: cwd.real,
    home: home.real,
    userHome: userHome.real,
    signalServer: (signal) => {
      signalTsukumo(child, signal)
    },
    runClockThroughPing: async (elapsedMs) => {
      const answered = messages.waitForNextPingAnswer()
      await page.clock.runFor(elapsedMs)
      await answered
      await nextAnimationFrame(page)
    },
    waitForEvent: async (kind, occurrence = 1) => {
      await messages.waitForEvent(kind, occurrence)
      await nextAnimationFrame(page)
      waitedNothing = false
      progress.reach(kind, occurrence)
    },
    waitForTasksContaining: async (ids) => {
      await messages.waitForEventMatching("tasks-changed", (event) => {
        const tasks = asRecord(event["tasks"])
        if (tasks["kind"] !== "known") {
          return false
        }
        const order = Array.isArray(tasks["order"]) ? tasks["order"] : []
        const presentIds = new Set(order.map((id) => String(id).toLowerCase()))
        return ids.every((id) => presentIds.has(id.toLowerCase()))
      })
      waitedNothing = false
      await nextAnimationFrame(page)
    },
    revealAfterResponse: async (target, { response, baseline }) => {
      const counted = await countedBefore(baseline, () => responses.count(response))
      await responses.waitForCount(response, counted + 1)
      waitedNothing = false
      await advanceClockUntilVisible(page, target)
    },
    revealUsageAfterTurn: async (occurrence) => {
      await messages.waitForEvent("turn-finished", occurrence)
      waitedNothing = false
      progress.reach("turn-finished", occurrence)
      for (const title of USAGE_GAUGE_TITLES) {
        await advanceClockUntilVisible(
          page,
          page.locator(
            `button[title="${title}"][data-finished-turn-count="${String(occurrence)}"]:not([aria-busy="true"])`,
          ),
        )
      }
    },
    waitForPending: async (id) => {
      await messages.waitForEventMatching("pending-changed", (event) =>
        Array.isArray(event["pending"])
          ? event["pending"].some((ask) => String(asRecord(ask)["id"]) === id)
          : false,
      )
      waitedNothing = false
      progress.reachPending(id)
      await nextAnimationFrame(page)
    },
    resize: async (viewport) => {
      await page.setViewportSize(viewport)
      await page.waitForFunction(
        ({ width, height }) => window.innerWidth === width && window.innerHeight === height,
        viewport,
      )
    },
    announced: () =>
      page.evaluate((logName) => {
        const log: unknown = Reflect.get(window, logName)
        return Array.isArray(log) ? log.map(String) : []
      }, ANNOUNCED_LOG),
    settleAndMatch: async (elapsedMs) => {
      const { texts, outDir } = await settleAndWrite(elapsedMs)
      await shootOnMismatch(page, options.scenario, () => {
        matchArtifact(options.scenario, "dom", texts.dom, outDir)
        assertNoMessagesExpected(options.scenario)
      })
    },
    settleAndMatchWithMessages: async (elapsedMs) => {
      const { texts, outDir } = await settleAndWrite(elapsedMs)
      await shootOnMismatch(page, options.scenario, () => {
        matchArtifact(options.scenario, "dom", texts.dom, outDir)
        matchArtifact(options.scenario, "messages", texts.messages, outDir)
      })
    },
    settleAndMatchPicked: async (elapsedMs) => {
      const { texts, outDir } = await settleAndWrite(elapsedMs)
      await shootOnMismatch(page, options.scenario, () => {
        matchPickedArtifact(options.scenario, texts.dom, outDir)
        assertNoWholeDomExpected(options.scenario)
        assertNoMessagesExpected(options.scenario)
      })
    },
    settleAndMatchPickedWithMessages: async (elapsedMs) => {
      const { texts, outDir } = await settleAndWrite(elapsedMs)
      await shootOnMismatch(page, options.scenario, () => {
        matchPickedArtifact(options.scenario, texts.dom, outDir)
        assertNoWholeDomExpected(options.scenario)
        matchArtifact(options.scenario, "messages", texts.messages, outDir)
      })
    },
  }
}

/** 食い違いで落ちた回だけ、残した成果物の保存先へスクリーンショットを足して投げ直す。 */
async function shootOnMismatch(page: Page, scenario: string, match: () => void): Promise<void> {
  try {
    match()
  } catch (error) {
    if (error instanceof ArtifactMismatchError) {
      await page.screenshot({ path: path.join(error.failureDir, `${scenario}.png`) })
    }
    throw error
  }
}
