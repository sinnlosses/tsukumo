// tsukumo のエントリポイント。
// 引数の受け取り・環境変数の読み出し・起動の仕方の振り分け・終了コードの返し方だけを持ち、起動の段取りは `run` が進める。

import { basename } from "node:path"
import process from "node:process"

import { run } from "./main.ts"
import { devHomePlaces } from "./server/adapter/tsukumo-home.ts"
import {
  readMainCheckoutRoot,
  readOwnCheckoutRoot,
} from "./server/checkout/adapter/checkout-root.ts"
import { prepareDevHome } from "./server/checkout/adapter/dev-home.ts"
import { decideLaunchKind } from "./server/checkout/core/launch-kind.ts"
import { ENV_NAMES, readConfig, readDevelopmentConfig } from "./server/core/config.ts"
import { DEFAULT_VIEW_PORT } from "./server/core/view-port.ts"
import { runGit } from "./server/repository/adapter/git.ts"
import { openPredecessorChannel } from "./server/resident/adapter/predecessor-channel.ts"
import {
  RESIDENT_SERVER_FLAG,
  SUCCESSOR_SERVER_FLAG,
} from "./server/resident/adapter/resident-launch.ts"
import { VIEW_PORT_FALLBACK_ATTEMPTS } from "./server/view-server/core/port-resolution.ts"
import { nonBlankString } from "./shared/utils/non-blank-string.ts"
import { enterResidentServer, stopResidentServer } from "./wiring/resident-entry.ts"

/**
 * `bin/tsukumo` が名乗る内部の引数。
 * 環境変数にすると claude の子へ伝わり、その中で `pnpm run start` したものまで `bin/tsukumo` に見える。
 */
const BIN_ENTRY_FLAG = "--entry"

const USAGE = `tsukumo — キャラクターと一緒に仕事をするためのターミナル環境

使い方:
  tsukumo          ページを前に出す。セッションが無ければ、打ったディレクトリの新しいセッションを始める。
                   あれば始めずに、打った場所のプロジェクトを一覧に加える（git の外で打つと、いつも始める）
  tsukumo --stop   常駐のサーバを止める（途中で終わるセッションの件数を出して確かめる。並んでいた
                   セッションは、次に起動したとき同じ番号で並ぶ）

全部のセッションは、端末から切り離した常駐のサーバ1つが持つ。動いていなければ tsukumo が起動し、
端末やページのタブを閉じても止まらない。止めたあとも落ちたあとも、次に起動すると、並んでいた
セッションが休止したまま同じ番号で並び、次の依頼で続きから動く。
**tsukumo で始めるセッションは常に新規から始まる**（ほかのセッションへは、画面の切り替えか
始め方の一覧の「前回の続き」から戻る。docs/requirements.md「セッションの復元」）。

常駐のサーバを使うのは、本体のチェックアウト（リポジトリの主の作業ツリー）の tsukumo だけ。
ほかの作業ツリーの bin/tsukumo・pnpm run start・pnpm run dev・TSUKUMO_DRIVER=fake は開発用のインスタンスになり、
打った端末の前面で1セッションを動かす（Ctrl-C で止める）。

引数:
  --dev     開発用のインスタンスで、src/browser/ の中身を変えて保存すると Vite の開発サーバを起こして
            タブを読み込み直し、以後の保存を画面の状態を保ったまま当てる（起こすまでは組み立て済みの
            画面を配る）（tsukumo 自身を直しながら動かすとき用。pnpm run dev が渡す。src/ の browser
            以外を直したときは上げ直しが要り、開発サーバを起こしていれば下ろす）

環境変数:
  TSUKUMO_VIEW_PORT   ビューを配るポート（常駐のサーバの既定は ${String(DEFAULT_VIEW_PORT)}。既定のまま塞がっていたら
                      ${String(VIEW_PORT_FALLBACK_ATTEMPTS)}個先まで順にずらす。明示的に指定したときはずらさず
                      そのまま失敗する。0 を渡すと空きポートを使う。開発用のインスタンスの既定は空きポート。
                      動いている常駐のサーバのポートは変わらない）
  TSUKUMO_VIEW_PORT_FALLBACK_BASE
                      TSUKUMO_VIEW_PORT が未設定のときの既定の帯の起点を差し替える（既定
                      ${String(DEFAULT_VIEW_PORT)}。読めない値は無視して既定のまま）。日常の起動では使わない
                      ——実際の既定の帯を塞がずに「全部塞がっている」経路を確かめる
                      test/cli.test.ts のための環境変数
  TSUKUMO_CHARACTER   キャラクターパックのディレクトリ（既定は tsukumo 自身の同梱の
                      characters/tsukumo-spirit。自分の素材を使うときは起動先の
                      characters/local などを指す。相対パスは cwd 相対、絶対パスはそのまま）
  TSUKUMO_OPEN_VIEW   ページを前に出すか（既定は出す。0 を渡すと出さず、URL だけを表示する）
  TSUKUMO_DRIVER      セッションドライバ（既定 sdk。fake は claude を起こさず疑似セッションを
                      流す）
  TSUKUMO_FAKE_SCENE  fake のとき、起こした直後に流す疑似セッションの場面の名前（既定は流さない。
                      カンマで並べると n 件目のセッションに n 番目を流し、尽きたら最後を使う。
                      依頼を送らずにその画面を出すための環境変数で、状態のカタログを撮る
                      scripts/capture/capture-catalog.ts が使う）
  TSUKUMO_FAKE_SCENE_UNTIL  名指しした場面の手を先頭から何個まで流すか（正の整数。既定は全部。
                      場面の途中の画を撮る scripts/capture/capture-view.ts の --until-step が使う）
  TSUKUMO_FAKE_SESSION  fake のとき読む疑似セッションの索引のファイル（既定は同梱の
                      fixture/fake-session/index.json。場面は同じディレクトリの <場面名>.json。
                      相対パスは cwd 相対）。架空の会話だけを読ませ、
                      実物の会話（transcript・SDK のイベント）は渡さない
  TSUKUMO_TW          ワークフローの設定の読み書きと hook（lap-hook・ask-guard）で呼ぶ tw のパス
                      （既定は取り込みの bin/tw。取り込みを載せないときは PATH の tw）。疑似セッションの撮影や
                      自動テストで、取り込みを書き換えずに偽の tw へ差し替えるための環境変数
  TSUKUMO_HOME        tsukumo が自分の持ち物を置くホーム（既定 ~/.tsukumo。覚えたキャラクター・
                      あらすじと会話のアーカイブ・トークンの記録・画面から作ったパックがこの下に並ぶ）。
                      常駐のサーバはホームごとに1つ。開発用のインスタンスの既定は
                      ~/.tsukumo/dev/<チェックアウトの名前>/ で、初めての起動のときに ~/.tsukumo から
                      設定とキャラクターのパックだけを写す。相対パスは cwd 相対、絶対パスはそのまま
`

/**
 * 終了コードを返す。開発用のインスタンスと常駐のサーバは、0 を返したあともプロセスを生かし続けるので、
 * 呼び出し側は 0 以外のときだけ `process.exit` する。
 */
async function main(args: readonly string[], cwd: string): Promise<number> {
  if (args.includes("--help")) {
    process.stdout.write(USAGE)
    return 0
  }

  // 環境変数と起こしたディレクトリを読むのはここだけで、環境変数の解釈は `readConfig` が持つ。
  // 写しを渡すのは、Vite の開発サーバ（`startUiDevServer`）が `process.env.NODE_ENV` を、`runDevelopment` が
  // ホームを書き換えても、claude の子プロセスへ渡す環境に混ざらないようにするため。
  const env = { ...process.env }
  const config = readConfig(env)
  const ownRoot = readOwnCheckoutRoot()
  if (args.includes(RESIDENT_SERVER_FLAG)) {
    return run(config, { kind: "resident", cwd: ownRoot })
  }
  if (args.includes(SUCCESSOR_SERVER_FLAG)) {
    const predecessor = openPredecessorChannel()
    if (predecessor === undefined) {
      process.stderr.write("tsukumo: 引き継ぐ元の常駐のサーバに起動されていない\n")
      return 1
    }
    return run(config, { kind: "resident", cwd: ownRoot, predecessor })
  }

  const devServer = args.includes("--dev")
  const stops = args.includes("--stop")
  const launch = decideLaunchKind({
    throughBin: args.includes(BIN_ENTRY_FLAG),
    driver: config.driver.kind,
    devServer,
    ownRoot,
    mainRoot: await askMainCheckoutRoot(ownRoot),
  })
  if (launch.kind === "resident-entry") {
    return stops ? stopResidentServer() : enterResidentServer({ env, cwd }, ownRoot)
  }
  if (launch.notice !== undefined) {
    process.stderr.write(`tsukumo: ${launch.notice}\n`)
  }
  if (stops) {
    process.stderr.write(
      "tsukumo: 開発用のインスタンスは Ctrl-C か node scripts/runtime/stop.ts で止める\n",
    )
    return 1
  }
  return runDevelopment(env, { cwd, devServer, checkoutName: basename(ownRoot) })
}

/** 本体のチェックアウトの根。git は自分の根で起こし、打った場所の `.git` の設定を読ませない。 */
async function askMainCheckoutRoot(ownRoot: string): Promise<string | undefined> {
  const outcome = await runGit(ownRoot, ["worktree", "list", "--porcelain", "-z"])
  return outcome.kind === "output" ? readMainCheckoutRoot(outcome.stdout) : undefined
}

/** ホームを渡されていなければ、本体のホームと分けた専用のホームで動かす。 */
function runDevelopment(
  env: Readonly<Record<string, string | undefined>>,
  launch: { readonly cwd: string; readonly devServer: boolean; readonly checkoutName: string },
): Promise<number> {
  const config = readDevelopmentConfig(env)
  const { cwd, devServer, checkoutName } = launch
  if (nonBlankString(env[ENV_NAMES.home.name]) !== undefined) {
    return run(config, { kind: "development", cwd, devServer })
  }
  const places = devHomePlaces(checkoutName)
  prepareDevHome(places)
  process.env[ENV_NAMES.home.name] = places.home
  return run(config, { kind: "development", cwd, devServer, baseHome: places.baseHome })
}

const exitCode = await main(process.argv.slice(2), process.cwd())
if (exitCode !== 0) {
  process.exit(exitCode)
}
