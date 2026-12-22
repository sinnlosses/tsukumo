// 部屋（tsukumo のビュー）を iframe で格子に並べるハブのページを、いまのホスト（tsukumo と同じ設定で選ぶ）のタブで開く。
// 並べるのは所在のファイルを書いた動いている tsukumo だけ。
//
// 使い方: tsukumo-hub [N]
// N の有無にかかわらず動いている部屋を全部並べ、N を渡すと打った cwd で tsukumo を N 個子として起こす。
// ハブが起こしていない部屋は、ホストが orca か cmux ならマスから部屋の実際のタブへ移れる（子は自分のタブを持たない）。
// ハブが動いているあいだに打ち直すと、新しく起きずに、動いているハブ（`$TSUKUMO_HOME/hub-location.json` の所在）へ
// 画面を出すよう頼んで終わる。N を渡すと、そのハブが打ち直した cwd で N 個起こす。
//
// 端末で打ったプロセスが動くあいだ常駐する。127.0.0.1 の空きポート（OS に選ばせるので、tsukumo の
// 探索範囲には入らない）で格子を配る小さな HTTP サーバになり、ページが表示の形（snapshot）を読むたびに
// 部屋を拾い直して組み立て直す（ブラウザの再読み込みも、ページ内の「再読み込み」も同じ経路）。
// 表示の形には全部の部屋の起動トークンが入るので、表示の形と部屋の起動トークンはメモリだけに置き、
// 格子のサーバ用の乱数の鍵（`?t=`）は所在（利用者だけが読める）にだけ書き、鍵が付いていない要求は断る。
//
// 終わるのは「全部止めて終わる」・Ctrl-C・SIGTERM・SIGHUP だけで、画面を閉じても終わらない。
// 終わるときはハブが起こした子をまとめて止め、所在を消す。自分が起こしていない tsukumo のプロセスは変えない。

import process from "node:process"

import { errorMessage } from "../../src/browser/utils/error-message.ts"
import { readConfig } from "../../src/server/core/config.ts"
import type { ShowViewResult } from "../../src/server/host/core/host.ts"
import { isProcessAlive } from "../../src/server/session-driver/adapter/process-alive.ts"
import { readRememberedGearPreferences } from "../../src/server/session/adapter/remembered-default.ts"
import { readUiBundle, type UiBundle } from "../../src/server/view-server/adapter/build/bundle.ts"
import { createStartupToken } from "../../src/server/view-server/adapter/server.ts"
import { createHost } from "../../src/wiring/host.ts"
import { formatRoomList, parseGridArguments, settleStarts } from "./grid-launch.ts"
import {
  defaultHubLocationPath,
  readHubLocation,
  removeHubLocation,
  resolveHubStart,
  writeHubLocation,
} from "./hub-location.ts"
import { hubPageBundleStart } from "./hub-page-bundle.ts"
import { createHubServer, gridRoomPorts, hubGridUrl, listen } from "./hub-server.ts"
import { askHubToReopen, type ReopenRequest } from "./reopen-hub.ts"
import { showHubView } from "./show-hub.ts"
import { createHubChildren } from "./spawn-children.ts"
import { createGitWorktrees } from "./worktree-git.ts"

await main()

async function main(): Promise<void> {
  const args = parseGridArguments(process.argv.slice(2))
  if (args.kind === "usage") {
    process.stderr.write(args.message)
    process.exit(2)
  }
  const locationPath = defaultHubLocationPath()
  await handOverToRunningHub(locationPath, {
    cwd: process.cwd(),
    ...(args.kind === "spawn" ? { count: args.count } : {}),
  })
  const pageBundle = await readHubPageBundle()
  const config = readConfig(process.env)
  const host = createHost(config.host, config.cmuxWorkspaceId)
  const key = createStartupToken()
  const children = createHubChildren()
  let shown: ShowViewResult | undefined
  let stopping = false

  const server = createHubServer({
    key,
    cwd: process.cwd(),
    host,
    pageBundle,
    readAppearanceColor: () => readRememberedGearPreferences().values.appearanceColor,
    readListWidth: () => readRememberedGearPreferences().values.hubListWidth,
    worktrees: createGitWorktrees(),
    children,
    isStopping: () => stopping,
    onStopAll: () => stop({ closeView: true }),
    onReopen: async (request) => {
      // 先に起こすので、出した画面に起動中の行が並ぶ。
      const starts =
        request.count === undefined
          ? undefined
          : children.launch({ count: request.count, cwd: request.cwd })
      // 起動の途中は画面を出さない。起動の終わりに出す。
      if (shown !== undefined) {
        const result = await showHubView(shown, host, url)
        shown = result.shown
        const stream = result.shown.kind === "ok" ? process.stdout : process.stderr
        stream.write(result.line)
      }
      if (starts !== undefined) {
        const outcome = settleStarts(await starts)
        process.stdout.write(
          `打ち直しで ${request.cwd} に起こした:\n${formatRoomList(outcome, gridRoomPorts(children.states()))}`,
        )
      }
    },
  })

  /** 何度呼んでも、止める処理は最初の1回だけ走る。 */
  async function stop(options: { readonly closeView: boolean }): Promise<void> {
    if (stopping) {
      return
    }
    stopping = true
    // 最初に消す。止めている最中に打ち直したハブが、終わりかけのこのハブに頼まないように。
    try {
      removeHubLocation(locationPath, { kind: "pid", pid: process.pid })
    } catch (error) {
      process.stderr.write(`ハブの所在を消せなかった: ${errorMessage(error)}\n`)
    }
    if (options.closeView && shown?.kind === "ok") {
      const closed = await shown.close()
      if (closed.kind === "failed") {
        process.stderr.write(`格子のタブを閉じられなかった: ${closed.reason}\n`)
      }
    }
    server.closeAllConnections()
    server.close()
    await children.stop()
  }

  const port = await listen(server)
  // 子を起こす前に受ける。待ちのあいだに格子だけが終わると、起こした子が残る。
  // 1回目は片付けてから終わり、片付けが詰まっても2回目の Ctrl-C は既定どおりすぐ終わる。
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      void stop({ closeView: true })
    })
  }
  const url = hubGridUrl(port, key)
  writeHubLocation(locationPath, { pid: process.pid, port, url })
  let roomList = ""
  if (args.kind === "spawn") {
    const outcome = settleStarts(await children.launch({ count: args.count, cwd: process.cwd() }))
    if (stopping) {
      return
    }
    roomList = formatRoomList(outcome, gridRoomPorts(children.states()))
    if (outcome.kind === "abort") {
      process.stdout.write(roomList)
      process.stderr.write("どの tsukumo も起きなかったので、格子を開かずに終わる\n")
      await stop({ closeView: false })
      process.exit(1)
    }
  }
  process.stdout.write(`格子の URL: ${url}\n${roomList}`)
  shown = await host.showView(url)
  reportShown(shown)
  process.stdout.write(
    "再読み込みで並べ直す。画面を閉じても止まらない（打ち直すと画面を出す）。止めるのはページの「全部止めて終わる」か Ctrl-C\n",
  )
}

/** 動いているハブが頼みを受ければ、新しく起こさずに 0 で終わる。ハブが本文を断れば 1 で終わる。 */
async function handOverToRunningHub(locationPath: string, request: ReopenRequest): Promise<void> {
  const start = await resolveHubStart(request, {
    read: () => readHubLocation(locationPath),
    isAlive: isProcessAlive,
    ask: (location, body) => askHubToReopen(location.url, body),
    remove: (expected) => {
      removeHubLocation(locationPath, expected)
    },
  })
  switch (start.kind) {
    case "reopened":
      process.stdout.write(`動いているハブに画面を出すよう頼んだ: ${start.url}\n`)
      process.exit(0)
    case "failed":
      process.stderr.write(`動いているハブに頼みを断られた: ${start.reason.trimEnd()}\n`)
      process.exit(1)
    case "start-new":
      return
  }
}

/** React のページの組み立て物（`dist/hub/`）。無ければ理由を出して 1 で終わり、古ければ知らせて続ける。 */
async function readHubPageBundle(): Promise<UiBundle> {
  const start = hubPageBundleStart(await readUiBundle("hub"))
  if (start.kind === "exit") {
    process.stderr.write(start.reason)
    process.exit(start.code)
  }
  if (start.notice !== undefined) {
    process.stderr.write(start.notice)
  }
  return start.bundle
}

function reportShown(shown: ShowViewResult): void {
  if (shown.kind === "failed") {
    process.stderr.write(`格子のタブを開けなかった: ${shown.reason}\n`)
  }
}
