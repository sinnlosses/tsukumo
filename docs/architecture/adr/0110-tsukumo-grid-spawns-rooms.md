# `tsukumo-grid [N]` を別の bin にし、打った場所で tsukumo を N 個起こして格子に並べ、閉じたら子ごと止める（2026-12-04）

ステータス: 一部置き換え（→ 0126・0157・0163・0174）

覆された決定:

- 0126: サーバは最新の番号の別れだけを数える（論点 1: 閉じたことの知り方）
- 0126: `left` は `load === latestLoad` のときだけ `leftAt` を立てる（データの形）
- 0157: 口は別の bin `tsukumo-grid [N]`（決まっていること 1）。bin は `tsukumo-hub` に改める
- 0157: 格子を閉じると起こした子もまとめて止める（決まっていること 5・論点 1: 閉じたことの知り方）。画面を閉じても止めない
- 0157: N なしは何も止めない `running`、N ありは子だけを並べる（論点 2・データの形）。動いている部屋を全部並べ、部屋ごとに持ち主を持つ
- 0157: 置き場 `scripts/grid/` と入口 `bin/tsukumo-grid`（論点 3）、ログの置き場 `grid-log`（論点 4）
- 0157: 格子は格子のページがあるあいだだけ動く（対象外の線）
- 0163: 格子は tsukumo の外の道具なので `src/` に入れない（論点 3: 置き場と入口）。ページは `src/browser/` で tsukumo の部品から組み、サーバは `scripts/hub/` に残す
- 0174: 格子は tsukumo の外の道具で、打った場所で tsukumo を子として起こして並べ、tsukumo 本体は1画面＝1セッションのまま変えないこと（決定の全体）。tsukumo 本体を常駐の1サーバにして全セッションを台帳で持ち、ハブを本体の画面に吸収する

**格子は tsukumo の外の道具のまま、別の bin `tsukumo-grid [N]` にする。`tsukumo-grid N` は打った cwd で tsukumo を N 個（1〜20）、子プロセスとして `TSUKUMO_OPEN_VIEW=0` で起こし、各子が書く所在のファイルのうち pid か親の pid が自分の子のものだけを拾って格子に並べ、いまのホストの `showView` でタブを開く。格子のページは閉じるときに別れの合図（`pagehide` の `sendBeacon`）を送り、5 秒のうちに次の読み込みが来ないか、ホストに問うた格子のタブが無いと2回続けて分かれば格子は閉じたとみなして、Ctrl-C と同じく子へ SIGTERM、10 秒で終わらない子へ SIGKILL を送る。N を省くと動いている部屋を並べるだけで、何も起こさず何も止めない（`package.json` の `grid` の script の役をここへ畳む）。子の出力は起動トークンを伏せて `$TSUKUMO_HOME/grid-log/` の下へ部屋ごとに分け、7 日で消す。tsukumo 本体は1画面＝1セッションのまま変えない。**

利用者は、どのリポジトリからでも1コマンドで tsukumo を N 個起こし、格子のページで並べて見たい。今の格子（`package.json` の `grid` の script、中身は `scripts/capture/` の下）は tsukumo のリポジトリでしか打てず、起こす役も持たない。下の「決まっていること」の7点は会話で利用者が選んだもので、この ADR の前提として蒸し返さない。この ADR が決めるのは、7点を満たす形と、残っていた論点（閉じたことの知り方・今の script の扱い・置き場と入口・ログ・N の上限と子の失敗、bin の後段が持っていた子の待ち方・取り残し・N の伝え方）の結論。

## 何が困っていたか

- **tsukumo のリポジトリでしか打てない。** 格子の入口は `package.json` の script で、ほかのリポジトリの cwd からは打てない
- **起こす役が無い。** 格子は動いている部屋を並べるだけで、N 個の tsukumo を並べるには端末を N 枚開いて1つずつ打つしかない
- **部屋の拾い方と終わりどきが Orca に縛られている。** 部屋は待ち受けているポートと Orca のタブの URL を突き合わせて拾い、終わりどきも Orca のタブ一覧を間隔を空けて読んで決める。cmux やブラウザのタブでは部屋が拾えず、閉じても終わらない見込み
- **対象外の線が「手で打つスクリプト」で引いてある。** `docs/requirements/purpose-and-scope.md` の対象外「複数セッション・常駐」は、格子を起こす役を持たない外のスクリプトとして外しており、子を起こす形が線のどちら側かが決まっていない

## 前提の裏取り

| 論点 | 前提                                                     | 確かめた場所                                                                                                                                                                         | 結果                                                                                                                                                                       |
| ---- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 部屋 | 所在はタブを開かない設定でも書かれる                     | `src/wiring/view-opening.ts` の `registerExitAndOpenView`                                                                                                                            | `writeInstanceLocation` を `config.openView` を見る前に呼ぶ。`TSUKUMO_OPEN_VIEW=0` の子も所在を書く                                                                        |
| 部屋 | 所在の URL から部屋をそのまま開ける                      | `src/wiring/view-delivery.ts` の `url`、`src/server/view-server/adapter/server.ts` の `createStartupToken`、`src/shared/view-server/session-socket.ts` の `SESSION_TOKEN_QUERY_NAME` | `url` は `?t=<起動トークン>` 付き。起動トークンは 48 桁の16進で、クエリ名は `t`                                                                                            |
| 部屋 | 子の pid と所在の pid はずれうる                         | `src/cli.ts` の `delegatedExitCode`、`src/server/checkout/adapter/checkout-launch.ts` の `delegateToCheckout`、`bin/tsukumo`                                                         | tsukumo のリポジトリの別の作業ツリーで打つと、そのチェックアウトの `bin/tsukumo` を孫として起こし、所在を書くのは孫になる。`bin/tsukumo` は exec なので、孫の親の pid が子 |
| 部屋 | 同じディレクトリで複数起こしてもセッションを取り合わない | `docs/requirements/session-restore.md`「目印」                                                                                                                                       | 印の目印はビューのポート番号で、ポートがずれれば別の部屋になる                                                                                                             |
| 1    | ホストのポートにタブ一覧の口が無い                       | `src/server/host/core/host.ts`、`docs/architecture/adr/0015-single-host-port.md`                                                                                                     | 口は `showView`（閉じる手段を返す）と `openFile` の2つ                                                                                                                     |
| 1    | ブラウザのタブは閉じられない                             | `src/server/host/adapter/browser-host.ts` の `createBrowserHost`                                                                                                                     | `showView` が返す閉じる手段は失敗を返す                                                                                                                                    |
| 1    | Orca はしばらく表示していないページを止める              | `src/server/host/adapter/orca-host.ts` のタブを一覧する関数の説明                                                                                                                    | 止まったページは一覧に出ないか、`url` が空で出る。止めるときに `pagehide` が走るかは未計測                                                                                 |
| 1・2 | 今の格子は部屋の拾い方も終わりどきも Orca 専用           | `scripts/capture/` の格子の道具                                                                                                                                                      | 部屋はポートと Orca のタブの URL の突き合わせで拾い、終わりどきは `orca tab list` の見張り。打ち直したときに前回の格子のタブを閉じる処理も Orca のタブ一覧を読む           |
| 2    | 今の script を名指す文書は無い                           | `package.json`、`docs/` の grep                                                                                                                                                      | 名指すのは `package.json` の `grid` の script だけ。コメントの書き方の規約の「避ける」例が、格子の入口のファイルをバッククォートのパスで指している                         |
| 2    | 所在を書かない古いプロセスは部屋の URL を取り戻せない    | `scripts/runtime/lib/instance-location.ts` の `findRunningTsukumo`                                                                                                                   | 所在の無いプロセスはポートの走査でしか見つからず、起動トークンが分からない                                                                                                 |
| 3    | `bin/tsukumo` は mise の node で `src/cli.ts` を起こす   | `bin/tsukumo`                                                                                                                                                                        | symlink を解いて根を出し、mise → PATH の順で node を選び、`package.json` の `engines.node` を下限に確かめてから exec する                                                  |
| 4    | 子の stdout には起動トークンが出る                       | `src/wiring/view-opening.ts` の `announce`、`src/` の stdout への書き込みの grep                                                                                                     | stdout に出るのは起動の知らせ（起動トークン入りの URL）と `--help` の使い方だけ。子の出力をそのままファイルへ向けると起動トークンがディスクに載る                          |
| 4    | ホームの下の置き場は表で持つ                             | `src/server/adapter/tsukumo-home.ts` の `TSUKUMO_HOME_PLACES`                                                                                                                        | 置き場の名前はこの表から引く。格子のログの名前はまだ無い                                                                                                                   |
| 5    | 明示のポートはずらさない                                 | `src/server/view-server/core/port-resolution.ts` の `startOnResolvedPort`                                                                                                            | `TSUKUMO_VIEW_PORT` を渡すと一度だけ試す。既定の帯は `VIEW_PORT_FALLBACK_ATTEMPTS`（20）個までずらす。同じ明示ポートを N 個の子に渡すと1つしか起きない                     |
| 6    | 子は Ctrl-C と端末を閉じたときに自分で閉じる             | `src/wiring/view-opening.ts` の `stopSessionOnExit`                                                                                                                                  | SIGINT・SIGTERM・SIGHUP で所在のファイルを消し、セッションを閉じて抜ける                                                                                                   |
| 6    | 取り残しを止める道具がある                               | `scripts/runtime/stop.ts`                                                                                                                                                            | 動いている tsukumo を一覧し、`--port` で名指した1つだけを止める                                                                                                            |

論点の番号は下の「決めたこと」の論点 1〜5 と、bin の後段が持っていた論点（6）。

## 決めたこと

### 決まっていること（会話で利用者が選んだ7点）

1. **口は別の bin `tsukumo-grid [N]`。** tsukumo 本体の引数・サブコマンドにはせず、`package.json` の `bin` に並べて、どのディレクトリからでも打てるようにする。tsukumo 本体は1画面＝1セッションのまま
2. **`tsukumo-grid N` は打った cwd で tsukumo を N 個、子プロセスとして `TSUKUMO_OPEN_VIEW=0` で起こす。** 子は自分のタブを開かない
3. **部屋は所在のファイルから、自分が起こした子のものだけ拾う。** Orca のタブの一覧には頼らない。子と所在の pid がずれる場合は、所在に親の pid を足して拾う（下の「データの形」）
4. **格子のページは、いまのホスト（cmux・Orca・ブラウザ）のタブで開く**
5. **格子を閉じる（または Ctrl-C）と、起こした子もまとめて止める**
6. **子の端末出力は部屋ごとのログファイルへ分ける。** 端末には格子の URL と部屋の一覧だけを出す
7. **起動トークン入りの URL・格子の HTML はディスクに書かない。** 今の格子の扱い（メモリにだけ置き、格子のサーバ用の乱数の鍵が無い要求は断る）を保つ。ログにも起動トークンを伏せて書く（論点 4）

### データの形

名前は実装で用語集に合わせてよい。

```ts
// 所在のファイルに親の pid を足す（任意の欄。古いファイルは欠く）。所在を書く側が process.ppid を書く
instanceLocationSchema に ppid?: number

// 部屋の出どころ。止める相手を持てるのは spawned だけ
type RoomSource =
  | { readonly kind: "running" } // tsukumo-grid（N なし）
  | { readonly kind: "spawned"; readonly children: readonly GridChild[] } // tsukumo-grid N
type GridChild = { readonly index: number; readonly pid: number; readonly logPath: string }

// 子1つの起動の決着
type ChildStart =
  | { readonly kind: "located"; readonly child: GridChild; readonly location: InstanceLocation }
  | {
      readonly kind: "failed"
      readonly child: GridChild
      readonly reason: "spawn-error" | "exited" | "timeout"
    }

// 生きている所在から並べる部屋を選ぶ。spawned は pid か ppid が子の pid のものだけ
function roomLocations(
  source: RoomSource,
  live: readonly InstanceLocation[],
): readonly InstanceLocation[]

// 格子のページが開いているかの畳み込み（純粋）
type GridPresence = { readonly latestLoad: number; readonly leftAt?: number }
type GridPageEvent =
  | { readonly kind: "loaded" } // 格子のページの GET。latestLoad + 1 を HTML に埋める
  | {
      readonly kind: "left" // POST /room-grid/leave
      readonly load: number
      readonly hiddenForMs: number
      readonly at: number
    }
  | { readonly kind: "tick"; readonly at: number }
// left は load === latestLoad かつ hiddenForMs <= 1_000 のときだけ leftAt を立てる。loaded は leftAt を消す
// tick で leftAt から 5_000 ミリ秒を過ぎたら閉じた
```

- 子の一覧・格子のサーバ・GridPresence は1つのプロセス（`tsukumo-grid`）が持つ。所在のファイルは子ごとに別（今のまま）、ログも子ごとに別のファイルで、格子1回ごとに別のディレクトリ
- `running` は止める相手を型で持たないので、N を省いた格子が他人の部屋を止める誤りを書けない

### 論点 1: 閉じたことの知り方 — 格子のページの別れの合図と読み込みの番号

**採る: 格子のページを返すたびに読み込みの番号（1, 2, …）を HTML に埋める。ページの JS は1つだけで、`pagehide` の `persisted` が false のとき、`navigator.sendBeacon` で `POST /room-grid/leave?t=<鍵>&load=<番号>&hidden=<隠れていたミリ秒>` を送る（見えていれば 0。`visibilitychange` で隠れた時刻を覚える）。鍵が合わない要求は今と同じく断る。サーバは GridPresence で畳み、最新の番号の別れだけを数え、猶予 5 秒のあいだに次の読み込みが無ければ閉じたとみなす。**

- 再読み込みでは、新しいページの要求が古いページの `pagehide` より先に届く。古い番号の別れは捨て、逆順に届いても猶予のうちに次の読み込みが来れば取り消す
- 隠れて 1 秒を超えたページの別れは数えない。Orca が裏のページを止めるときに `pagehide` が走っても子を止めないため。見えているタブを閉じたときは、隠れてから `pagehide` まではミリ秒で済む
- 合図の無い切断（タブの破棄・ホストがページを止めた・スリープ）では終わらない。誤って子を止めるより止め損ねる側に倒し、Ctrl-C はいつも効く
- 最初の読み込みが来るまでは終わらない。ホストが `none` のときやタブを開けなかったときは、端末に出した URL を開けばよい
- Orca のタブ一覧の見張りと、打ち直したときに前回の格子のタブを閉じる処理は消す
- 止め損ねる場合: 裏に回したまま閉じたタブ、`pagehide` を走らせずにページを壊すホスト。どちらも下のタブの有無の問い合わせで拾い、拾えないホストでは Ctrl-C で止める

**加えて採る（2026-12-04 改訂）: `showView` が返す結果に、閉じる手段と並べて「そのビューがまだ見えているか」を問う手段を足す。格子は自分が開いた1枚だけを 3 秒ごとに問い、「無い」が2回続いたら閉じたとみなす。** cmux はタブを閉じても（`close-surface`）`pagehide`・`unload`・`visibilitychange` のどれも走らせず、別れの合図だけでは格子が終わらないと実測で分かったため。

- 問い合わせはホストのポートに新しい口を足さず、`showView` の結果に付く（閉じる手段と同じ扱い）。ホストの口が `showView` と `openFile` の2つであることは変えない（ADR 0015）
- 問うのは自分が開いた1枚だけで、タブの一覧を読んで部屋を拾う形には戻さない。cmux は今の `cmux --json tree` からその surface の有無を、Orca はそのタブの有無を見る
- 問い合わせそのものの失敗（ホストのコマンドが落ちた）は「無い」に数えない。止め損ねる側に倒す
- 問えないホスト（ブラウザ・`none`）は問い合わせを持たず、別れの合図と Ctrl-C だけで止まる
- 別れの合図と問い合わせのどちらで閉じたと知っても、止める処理は1回だけ走る

### 論点 2: 今の `package.json` の `grid` の script — `tsukumo-grid`（N なし）に畳む

**採る: N を省いた `tsukumo-grid` を RoomSource の `running` にする。生きている所在を全部並べ、何も起こさず、閉じても何も止めない（今の script の役）。`package.json` の `grid` の script は bin の後段で消し、それまでは格子の拾い方の後段の確かめに使う。**

- 同じ役の口を2つ残さない。呼ぶ側（利用者の手）を新しい口へ移してから古い口を消す
- 所在を書かない古いプロセス（ポートの走査だけで見つかるもの）は並べない。起動トークンを取り戻す道が無い

### 論点 3: 置き場と入口 — `scripts/grid/` と `bin/tsukumo-grid`

**採る: 格子のコードは `scripts/capture/` から `scripts/grid/` へ移し、テストも `test/scripts/grid/` へ移す。入口は `bin/tsukumo-grid` で、`bin/tsukumo` と同じ形の sh（symlink を解いて根を出し、mise の node で `scripts/grid/` の入口を exec）にし、`package.json` の `bin` に並べる。**

- 格子は tsukumo の外の道具（下の「対象外の線」）なので `src/` に入れない。`scripts/capture/` は撮影の道具の置き場なので、格子の置き場を分ける
- `scripts/hub/` の中は、純粋な部分（RoomSource の絞り込み・GridPresence・要求の振り分け・HTML・N の解釈・起動トークンを伏せる置き換え）と、外に触る入口（HTTP・ホスト・子・ログ）を分ける
- node を選ぶ部分（mise → PATH → `engines.node` の下限）は、`bin/` の下の共有の sh に1つだけ持ち、`bin/tsukumo` と `bin/tsukumo-grid` の両方が読む
- 子は格子と同じチェックアウトの `bin/tsukumo` を起こす（利用者が `tsukumo` と打ったときと同じ道）。exec なので子の pid がそのまま tsukumo の pid になる
- 格子のホストは tsukumo と同じ選び方（設定の host から `src/wiring/host.ts` の `createHost`）で選び、`showView` で開く。Ctrl-C のときは開いたタブを `showView` が返した閉じる手段で閉じる（ブラウザは閉じられない）

### 論点 4: ログ — `$TSUKUMO_HOME/grid-log/` の下に格子1回ごと、7 日

**採る: 置き場は `$TSUKUMO_HOME/grid-log/<YYYY-MM-DD-HHmmss>-<格子の pid>/<i>.log`（i は起こした順の 1 始まり）で、`TSUKUMO_HOME_PLACES` に `gridLog: "grid-log"` を足す。格子は子の stdout と stderr をパイプで受け、起動トークンの値（`t=` に続く 48 桁の16進）を伏せてから書く。ディレクトリは 0700、ファイルは 0600。名前の日付から 7 日を過ぎたディレクトリを、格子を起こすたびに消す。**

- 子の出力をそのままファイルへ向けると、起動トークンがディスクに載る（前提の裏取り）。決まっていることの 6 と 7 を両立させるには、格子が間に立って伏せるしかない
- `docs/architecture/conversation-safety.md` の表に1行足す。会話の複製ではない（tsukumo は stderr に会話を出さず、stdout の起動トークンは伏せる）
- 端末に出すのは格子の URL と部屋の一覧（番号・部屋の名前・ポート・ログのパス、起きなかった子は理由とログのパス）だけ

### 論点 5: N の上限と子の失敗 — N は 1〜20、失敗はその子だけ落とす

**採る: N は 1〜`VIEW_PORT_FALLBACK_ATTEMPTS`（20）の整数。外れたら何も起こさずに使い方と範囲を出して 2 で終わる。空きポートの数は先に数えず、帯が塞がっていれば子が「ポートがすべて塞がっている」で落ちる経路に任せる。全部の子が決着してから格子を1回開き、1つでも起きていれば開いて、起きなかった子は端末に理由とログのパスを出す。全部起きなければ格子を開かず 1 で終わる。**

- 既定の帯は 20 個で、21 個目からは必ず落ちる
- 子の env には `TSUKUMO_OPEN_VIEW=0` を足し、`TSUKUMO_VIEW_PORT` を外す（同じ明示ポートでは1つしか起きない）。ほか（`TSUKUMO_HOME`・ホストの判定）は引き継ぎ、格子と揃える。stdin は ignore
- 起きたあとに落ちた子は起こし直さない。再読み込みでそのマスが消える

### bin の後段が持っていた論点 — 子の待ち方・取り残し・N の伝え方

**採る: 子を起こしたら所在の置き場を 250 ms ごとに読み、`roomLocations` で子に当たる所在が出たら `located`。所在より先に子が終わったら `exited`、60 秒で出なければその子を止めて `timeout`。子は格子と同じプロセスグループで起こし（detached にしない）、閉じたときと Ctrl-C で子へ SIGTERM を送り、10 秒で終わらない子に SIGKILL を送る。N は bin の位置引数1つで渡す（論点 5 の範囲）。**

- Ctrl-C と端末を閉じたときの SIGINT・SIGHUP は、同じプロセスグループの子にもカーネルから直に届き、子は自分で閉じる（前提の裏取り）
- 止める操作は何度呼んでも同じ結果にする。閉じた合図と Ctrl-C が重なっても、送る合図と待つ上限は1回ぶん
- 格子だけが SIGKILL で殺されたときの取り残しは受け入れる。`tsukumo-grid`（N なし）で見つけ、`scripts/runtime/stop.ts` の `--port` で止められる

### 対象外の線

`docs/requirements/purpose-and-scope.md` の対象外「複数セッション・常駐」の線は保ち、格子の書き方を今の形に合わせる。格子は tsukumo の外の道具（`bin/tsukumo-grid`、中身は `scripts/hub/`）で、打った cwd で tsukumo を N 個子として起こす（N を省くと動いている部屋を並べるだけ）。各マスは1画面＝1セッションの部屋を iframe で覗くだけで、格子のページがあるあいだだけ動き、閉じるか Ctrl-C で起こした子ごと終わる。tsukumo 自身は複数セッションの切り替えも常駐のダッシュボードも持たない。

- 子を起こしても、各子は今までどおりの1画面＝1セッションの tsukumo で、`SessionManager` に手は入らない。束ねるのは外の道具で、tsukumo の中に常駐の親は無い

### 後段の切り方

| 順  | 作業                                                                                                                                                                                                                            | 難しさ |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | 格子の拾い方の後段: 所在に親の pid を足し、部屋を所在から拾い（RoomSource・`roomLocations`）、`scripts/grid/` へ移し、ホストの `showView` で開き、GridPresence と別れの合図、ホストへのタブの有無の問い合わせで終わりどきを知る | sonnet |
| 2   | bin の後段: `bin/tsukumo-grid` と node を選ぶ共有の sh、子を起こす・待つ・止める、ログ、N の解釈、`package.json` の `grid` の script を消す                                                                                     | sonnet |

順 2 は順 1 のあと。

## 採らなかった案

- **起こす役と並べる役を2プロセスに分ける**（起こす役が子 N 個と、pid の一覧を受ける今の格子の入口を起こし、格子のサーバの終了で子を止める）: 終わりどきが2プロセスに分かれ、終了コードで受け渡すことになる。起こす役か格子のサーバの片方が死ぬと、もう片方と子が残る。N を省いた形も「pid の一覧を省く＝全部」という暗黙の約束になり、止める相手を型で持てない
- **ホストのタブ一覧を見張る**（今の `orca tab list` の見張りを広げる）: ブラウザと `none` のホストでは一覧が取れず、閉じたことを知れない。cmux・Orca で使うにはホストのポートに一覧の口を足すことになり、`showView` 1つに閉じたホストの境界（ADR 0015）が広がる
- **格子のページからの接続（SSE）の切断を見張る**: Chrome のメモリの節約でタブが破棄されたときや、Orca が裏のページを止めたときにも切れるので、開いている格子の子を誤って止める
- **空きポートの数を先に数えて N を削る**: 数えた時点と子が待ち受ける時点のあいだに塞がりうるので、数えても子が落ちる経路は消えない。経路を1つにする
- **子を detached で起こす**: Ctrl-C と端末を閉じたときの合図がカーネルから子に届かなくなり、格子が先に死ぬと必ず取り残す
- **子の出力をそのままログファイルへ向ける**: 起動トークンがディスクに載る

## 未決

- cmux はタブを閉じても別れの合図が届かないと実測で分かり、論点1にタブの有無の問い合わせを足して決着した。Orca で別れの合図が届くかは未計測（問い合わせで拾うので、届かなくても止まる）
- Orca が裏のページを止めるときに `pagehide` が走るかは未計測。走っても、隠れて 1 秒を超えた別れは数えないので子は止まらない
