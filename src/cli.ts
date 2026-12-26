// tsukumo のエントリポイント。
// 引数の受け取り・環境変数の読み出し・終了コードの返し方だけを持ち、起動の段取りは `run` が進める。

import process from "node:process"

import { run } from "./main.ts"
import {
  delegateToCheckout,
  readCwdCheckout,
  readOwnCheckoutRoot,
} from "./server/checkout/adapter/checkout-launch.ts"
import {
  decideCheckoutDelegation,
  worktreeRootsOf,
  type CwdCheckout,
} from "./server/checkout/core/checkout-delegation.ts"
import { readConfig } from "./server/core/config.ts"
import { runGit } from "./server/repository/adapter/git.ts"
import { VIEW_PORT_FALLBACK_ATTEMPTS } from "./server/view-server/core/port-resolution.ts"
import { DEFAULT_VIEW_PORT } from "./shared/view-server/view-port.ts"

const USAGE = `tsukumo — キャラクターと一緒に仕事をするためのターミナル環境

使い方:
  tsukumo   （プロジェクトのディレクトリで打つ。開発中はリポジトリ直下の pnpm run start でも同じ）

引数:
  --dev     src/browser/ の中身を変えて保存すると Vite の開発サーバを起こしてタブを読み込み直し、
            以後の保存を画面の状態を保ったまま当てる（起こすまでは組み立て済みの画面を配る）
            （tsukumo 自身を直しながら動かすとき用。pnpm run dev が渡す。src/ の browser 以外を
            直したときは上げ直しが要り、開発サーバを起こしていれば下ろす）

起動すると Claude Code のセッションが立ち上がり、ビューの配信とレイアウトページのタブを
開くところまで1コマンドで進む。**セッションは常に新規から始まる**（前のセッションへは、
画面の切り替えか始め方の一覧の「前回の続き」から戻る。docs/requirements.md「セッションの復元」）。
カレントディレクトリを作業対象にする（claude を打つのと同じ感覚）。

環境変数:
  TSUKUMO_VIEW_PORT   ビューを配るポート（既定 ${String(DEFAULT_VIEW_PORT)}。既定のまま塞がっていたら
                      ${String(VIEW_PORT_FALLBACK_ATTEMPTS)}個先まで順にずらす。明示的に指定した
                      ときはずらさずそのまま失敗する。0 を渡すと空きポートを使う）
  TSUKUMO_VIEW_PORT_FALLBACK_BASE
                      TSUKUMO_VIEW_PORT が未設定のときの既定の帯の起点を差し替える（既定
                      ${String(DEFAULT_VIEW_PORT)}。読めない値は無視して既定のまま）。日常の起動では使わない
                      ——実際の既定の帯を塞がずに「全部塞がっている」経路を確かめる
                      test/cli.test.ts のための環境変数
  TSUKUMO_CHARACTER   キャラクターパックのディレクトリ（既定は tsukumo 自身の同梱の
                      characters/tsukumo-spirit。自分の素材を使うときは起動先の
                      characters/local などを指す。相対パスは cwd 相対、絶対パスはそのまま）
  TSUKUMO_OPEN_VIEW   起動時にタブを自動で開くか（既定は開く。0 を渡すと開かない）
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
                      **2つを並行して動かすときだけ**、TSUKUMO_VIEW_PORT と一緒に分けて渡す。
                      相対パスは cwd 相対、絶対パスはそのまま
`

/**
 * 終了コードを返す。0 のときはビューサーバとセッションを残したままプロセスを生かし続けるので、
 * 呼び出し側は 0 以外のときだけ `process.exit` する。
 */
async function main(args: readonly string[], cwd: string): Promise<number> {
  if (args.includes("--help")) {
    process.stdout.write(USAGE)
    return 0
  }

  // 環境変数と起こしたディレクトリを読むのはここだけで、環境変数の解釈は `readConfig` が持つ。
  // 写しを渡すのは、Vite の開発サーバ（`startUiDevServer`）があとで `process.env.NODE_ENV` を
  // 書き換えても、claude の子プロセスへ渡す環境に混ざらないようにするため。
  return run(readConfig({ ...process.env }), { devServer: args.includes("--dev"), cwd })
}

/**
 * 打った場所が別のチェックアウトの中なら、そこの bin/tsukumo へ委ねた結果の終了コードを返す。
 * 自分を起こしてよいときは `undefined`。
 */
async function delegatedExitCode(
  args: readonly string[],
  cwd: string,
): Promise<number | undefined> {
  const ownRoot = readOwnCheckoutRoot()
  const cwdCheckout = readCwdCheckout(cwd)
  const delegation = decideCheckoutDelegation(
    ownRoot,
    cwdCheckout,
    await readOwnWorktreeRoots(ownRoot, cwdCheckout),
  )
  if (delegation.kind === "delegate") {
    return delegateToCheckout(delegation.entry, args)
  }
  if (delegation.kind === "mismatch") {
    process.stderr.write(`${delegation.message}\n`)
    return 1
  }

  return undefined
}

/**
 * 自分のリポジトリに git が登録している作業ツリーの根。git は自分の根で起こし、打った場所では起こさない
 * （打った場所の .git の設定を読ませない）。別のチェックアウトの中で打ったときだけ聞き、聞けなければ空。
 */
async function readOwnWorktreeRoots(
  ownRoot: string,
  cwdCheckout: CwdCheckout,
): Promise<readonly string[]> {
  if (cwdCheckout.kind === "outside" || cwdCheckout.root === ownRoot) {
    return []
  }
  const outcome = await runGit(ownRoot, ["worktree", "list", "--porcelain", "-z"])

  return outcome.kind === "output" ? worktreeRootsOf(outcome.stdout) : []
}

const args = process.argv.slice(2)
const cwd = process.cwd()
const delegated = await delegatedExitCode(args, cwd)
if (delegated !== undefined) {
  process.exit(delegated)
}

const exitCode = await main(args, cwd)
if (exitCode !== 0) {
  process.exit(exitCode)
}
