# cmux のホストを足し、ビューは呼んだペインのタブに、ファイルはプレビューのタブに開く（2026-11-29）

ステータス: 置き換え済み（→ 0197）

> 置き換えられた: cmux のホストは `docs/architecture/adr/0197-drop-cmux-from-host.md` で外し、ホストは既定のブラウザと `none` の2つになった。

覆された決定:

- 0176: 自動の順を Orca → cmux → 既定のブラウザにし、TSUKUMO_HOST の値に orca を含めること（論点 1: cmux の中だと見分ける手がかり）
- 0176: 手で確かめるホストに Orca を含めること（論点 5: 手で確かめるホスト）
- 0176: アダプタが Orca を含む4つになること（ADR 0011・ADR 0015 との関係）

**ホストのアダプタに cmux を足す。`TSUKUMO_HOST` の値に `cmux` を足し、未設定のときは Orca の中なら `orca`、cmux の中（`CMUX_WORKSPACE_ID` がある）なら `cmux`、どちらでもなければ `browser` を選ぶ。`showView` は orca と同じく一覧から同じオリジンとパスのブラウザのタブを探して貼り直し、無ければ tsukumo を起こしたペインに新しいブラウザのタブを開く。`close` はそのタブを閉じる。`openFile` は `cmux open` で cmux のファイルのプレビューのタブに開く。`cmux` が無い・拒まれた・応答しないときは、orca と同じく開くのを諦めて動作を続け、URL は表示する。失敗の理由は固定の語と終了コードだけで組み、orca のような失敗の読み方は持たない。手で確かめるホストに cmux を足し、WebKit での描画は cmux の中で手で見る。**

2026-11-29 に、利用者が作業ツリー・ファイルの閲覧・tsukumo の表示を orca から cmux（libghostty のターミナルに、ワークスペースの列・ファイルの列・WebKit の埋め込みブラウザを持つ macOS アプリ）へ移したいと頼み、cmux のホストを足すこと、`cmux` を起こしてよい外部コマンドに足すこと、レポートのパスを `cmux open` で開くことを決めた。この記録はその形を決める。

## 何が困っていたか

- **orca が重い。** 手元の計測で Orca.app だけで約 1.6GB・CPU 約 47% を使う
- **cmux の中で起こすと既定のブラウザが開く。** cmux の中のシェルの `TERM_PROGRAM` は `ghostty` なので、`readHost` は `browser` を選び、`open <URL>` で cmux の外のブラウザが開く。cmux の埋め込みブラウザで見るには、表示された URL を手で開くしかない
- **要件が cmux のホストを対象外にしていた。** `docs/requirements/purpose-and-scope.md` の 2.2 は「Orca と macOS の既定のブラウザ以外のホストを作り込むこと」を対象外にし、`docs/requirements/constraint-and-environment.md` の実行時の依存にも `cmux` コマンドは無かった

WebKit で画面が描けない件は、入口で `temporal-polyfill` を読む変更で解けていて、cmux 0.65.2 の埋め込みブラウザで3列の会話画面が描けることを利用者が確かめた（`docs/requirements/purpose-and-scope.md` の 2.3）。

## 前提の裏取り

cmux 0.65.2（`cmux --version`）で、cmux の中のターミナルから打った。cmux の操作口は既定で cmux の中で起こしたプロセスだけを通し、外のプロセスからは拒まれる。

| 前提                             | 確かめた場所                                                    | 結果                                                                                                                                                                 |
| -------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cmux の中のシェルの環境変数      | cmux の中のシェルの `env`                                       | `TERM_PROGRAM=ghostty`。`CMUX_WORKSPACE_ID`・`CMUX_SURFACE_ID`・`CMUX_SOCKET_PATH` などが入る                                                                        |
| `cmux open` の既定の送り先       | `cmux open --help`                                              | `--workspace` の既定は `$CMUX_WORKSPACE_ID`、`--surface` の既定は `$CMUX_SURFACE_ID`。HTML は分割のブラウザ、Markdown はプレビュー、ほかはファイルのプレビューのタブ |
| `cmux open` の前に出すかどうか   | 同じ                                                            | 既定は「対話で打てば前に出し、エージェントやスクリプトから打てば裏で開く」。`--focus true` で前に出す                                                                |
| ブラウザを開く口                 | `cmux help browser`・`cmux new-surface --help`                  | `cmux browser open [url]` は呼んだ側のワークスペースに分割で開く。`cmux new-surface --type browser --pane <ペイン> --url <url>` は同じペインに新しいタブで開く       |
| 貼り直す口                       | `cmux help browser`                                             | `cmux browser --surface <ref> navigate <url>`                                                                                                                        |
| 閉じる口                         | `cmux close-surface --help`                                     | `cmux close-surface --surface <ref>`。生きたプロセスを殺すときだけ `--force` が要る                                                                                  |
| 呼んだ側の居場所                 | `cmux --json identify`                                          | `caller` に `workspace_ref`・`pane_ref`・`surface_ref`（`surface:<n>` の形）が入る                                                                                   |
| 開いているブラウザのタブの一覧   | `cmux --json tree --workspace <ref>`                            | ワークスペースのペインとタブが入れ子で出て、ブラウザのタブには `type: "browser"`・`ref`・`url` が付く                                                                |
| ペインの中のブラウザのタブの一覧 | `cmux --json browser --surface <ref> tab list`                  | そのタブと同じペインのブラウザのタブだけが `ref`・`url` 付きで出る                                                                                                   |
| 操作口が無いときの失敗           | `CMUX_SOCKET_PATH` を無いパスにして `cmux tree`                 | 終了コード 1、標準エラーに `Error: Socket not found at <パス>`                                                                                                       |
| 名指したタブが無いときの失敗     | 無い `surface:<n>` で `cmux --json browser --surface <ref> url` | 終了コード 1、標準エラーに `Error: invalid_params: Missing or invalid surface_id`                                                                                    |
| 中で起こしたかの見分け方         | `env -i` で環境変数を空にして `cmux tree`                       | 通る。cmux の操作口は環境変数ではなくプロセスの親子で見分けている                                                                                                    |

## 決めたこと

### 論点 1: cmux の中だと見分ける手がかり — `CMUX_WORKSPACE_ID` の有無。自動の順は Orca → cmux → 既定のブラウザ

`TSUKUMO_HOST` の値に `cmux` を足す（`orca` / `cmux` / `browser` / `none`）。未設定・知らない値のときは、`TERM_PROGRAM` が `Orca` なら `orca`、そうでなく `CMUX_WORKSPACE_ID` が空でなければ `cmux`、どちらでもなければ `browser`。

理由:

- **`TERM_PROGRAM` は使えない。** cmux の中でも `ghostty` で、素の Ghostty と見分けが付かない
- **`CMUX_WORKSPACE_ID` は、cmux のコマンドが既定の送り先に使う値そのもの。** `cmux open` も `cmux browser open` も、名指しが無ければこの値のワークスペースへ送る。この値が入っていれば、送り先が決まる
- **`CMUX_SURFACE_ID` でなく `CMUX_WORKSPACE_ID` を見る。** 開く先を決めるのはワークスペースとペインで、どちらも入るので1つで足りる。2つを見ても判定の結果は変わらない
- **Orca を先に見る。** cmux の中のターミナルから Orca を起こすと、Orca の中のシェルに `CMUX_*` が引き継がれうる。いま居る入れ物を言うのは `TERM_PROGRAM` のほうが確かなので、Orca を先に判定する

採らなかった案:

- **`TERM_PROGRAM` の値で見分ける**: 上のとおり `ghostty` で、素の Ghostty と区別できない
- **`cmux identify` を打って通るかで見分ける**: 起動のたびに外部コマンドを1回待つことになり、`cmux` が応答しないと起動が遅れる。環境変数で決まることをコマンドで確かめ直さない
- **自動では選ばず `TSUKUMO_HOST=cmux` のときだけ使う**: cmux の中で起こすたびに既定のブラウザが開く今の困りごとが残る

### 論点 2: 「同じ URL で何度呼んでもビューは1つ」の守り方 — orca と同じく、一覧から同じオリジンとパスのタブを探す

`showView` は、`cmux --json tree --workspace <CMUX_WORKSPACE_ID>` の一覧から `type` が `browser` でオリジンとパスが同じタブを探し、あれば `cmux browser --surface <ref> navigate <url>` で貼り直し、無ければ新しく開く（論点 3）。比べないクエリ（`?t=<起動トークン>`）の扱い、一覧が取れない・形が違うときに新しく開く側に倒すこと、貼り直しが失敗しても新しく開く側に倒さないことは、orca のアダプタ（`orca-host.ts` の `findViewPageId`・`openOrReuseView`）と同じにする。

`close` は、見せたタブの `ref` で `cmux close-surface --surface <ref>` を打つ。ブラウザのタブは生きたプロセスを持たないので `--force` は付けない。

理由:

- **起動ごとに覚え直さずに済む。** `showView` を呼ぶのは起動時の1回で（`src/wiring/view-opening.ts` の `openLayoutView`）、同じタブを使い回したいのは tsukumo を起こし直したとき。開いた `ref` をプロセスの中で覚えても、起こし直すと消える。ファイルに残すと、利用者がタブを閉じたときに古くなる。一覧を引けば、どちらの場合も今の様子から決まる（ADR 0015 の「開くと更新するを1つの操作にした」理由と同じ）
- **探す範囲を呼んだ側のワークスペースに絞る。** cmux では作業ツリーごとにワークスペースを分け、それぞれで tsukumo が動く。ほかのワークスペースのタブを掴むと、利用者が見ていない場所で貼り直される。ワークスペースの指定は `cmux open` などの既定と同じ `CMUX_WORKSPACE_ID` を使う
- **`cmux browser tab list` でなく `cmux tree` を使う。** `tab list` は名指したタブと同じペインのタブしか返さず、利用者がタブを別のペインへ動かすと見失う。`tree` はワークスペースの全てのペインを返す
- **一覧が返す `ref` をそのまま使う。** `close` で名指すのは、同じプロセスが一覧か作成で得た `ref` だけ

採らなかった案:

- **`cmux browser open` が返す `ref` を覚え、次は `navigate` にする**: 起こし直すと覚えた値が消えるので、起こし直すたびにタブが増える
- **`cmux browser tab list` で探す**: 上のとおり、ペインをまたいで探せない
- **`cmux --json tree --all` で全ての窓を探す**: ほかのワークスペースのタブを掴む

### 論点 3: 開く場所 — tsukumo を起こしたペインに新しいタブで開く

一覧に無かったときは、`cmux --json identify` の `caller.pane_ref` を読み、`cmux --json new-surface --type browser --pane <pane_ref> --url <url> --focus true` で、tsukumo を起こしたターミナルと同じペインに新しいブラウザのタブを開いて前に出す。返った `surface_ref`（`tree` の `ref` と同じ値）を `close` に使う。

理由:

- **利用者のいまの置き方に合う。** 利用者は cmux で tsukumo を起こしたターミナルと会話画面のブラウザを、同じペインのタブに並べている（2026-11-29 の `cmux tree` で、同じペインに `terminal` と `browser` のタブが1つずつ）。tsukumo の画面は3列で幅を使うので、分割で半分に削らない
- **起動したら画面を見せる。** tsukumo を起こすのは画面を見るためなので、新しく開いたときは `--focus true` で前に出す（`new-surface` の既定は前に出さない）
- **ペインを名指す。** `new-surface` に `--pane` を渡さないとどのペインに開くかが help に書かれていないので、`identify` で呼んだ側のペインを引いて名指す

貼り直すときは前に出す操作を足さない。orca の貼り直し（`orca goto`）と揃え、利用者がほかのタブを見ている最中に画面を奪わない。

採らなかった案:

- **`cmux browser open`（呼んだ側のワークスペースに分割）**: 3列の画面が半分の幅になり、ターミナルとの行き来に分割の線を動かすことになる
- **`cmux open <url>`**: help が URL の開き方（分割かタブか）を書いておらず、HTML のファイルは分割で開くと書いてあるので、分割に倒れうる
- **`new-surface` に `--placement dock`（右の列の Dock）**: 3列の画面を細い列に押し込む

### 論点 4: `cmux` が無い・拒まれた・応答しないとき — 開くのを諦めて動作を続け、失敗の読み方は持たない

orca と同じく、失敗を例外にせず `HostResult` の `failed` で返し、起動は続けて URL を表示する。1回のコマンドに5秒の上限を付ける（orca と同じ）。失敗の理由は、固定の日本語の語と、コマンドが無いこと（`ENOENT`）と終了コードだけで組み、標準出力・標準エラーの文は読まない。orca の `orca-failure.ts` に当たるものは作らない。

理由:

- **要件がそう決めている。** ホストのコマンドが無い・失敗したときは、ビューを開くことを諦めて動作を続ける（`docs/requirements/purpose-and-scope.md` の 2.2）。cmux だけ起動失敗にする理由は無い
- **標準エラーの文は値を含む。** 確かめた失敗は `Error: Socket not found at <パス>` と `Error: invalid_params: <文>` の形で、前者は手元のパスを含む。orca のアダプタが `error.message` を読まないのと同じ理由で、値が紛れ込む文を理由に入れない
- **利用者が自力で直せる失敗の語が見つかっていない。** orca の失敗の読み方は「一覧が古い」などの直せる失敗を伝えるためにある。cmux で確かめた失敗のうち `invalid_params` は tsukumo の側の誤りで、利用者には直せない。直せる失敗の語が見つかったら、そのとき読み方を足す
- **拒まれる場面は自動では起きない。** 自動で `cmux` を選ぶのは `CMUX_WORKSPACE_ID` があるとき、つまり cmux の中で起こしたときで、操作口はその子のプロセスを通す。拒まれるのは、cmux の外で `TSUKUMO_HOST=cmux` を手で選んだときだけ

採らなかった案:

- **cmux の失敗の読み方を orca と同じ形で作る**: 読む語の表に載せるものがまだ無い
- **`cmux` が無ければ `browser` に倒す**: 利用者が選んだ（または cmux の中にいる）のに cmux の外のブラウザが開く。orca のホストも `orca` が無ければ倒さず諦める

### 論点 5: 手で確かめるホスト — cmux を足す。WebKit の描画は cmux の中で手で見る

手で確かめるホストを Orca・cmux・macOS の既定のブラウザの3つにする。cmux では、cmux の中で tsukumo を起こし、次の3つを見る。

1. 起こすと、同じペインに会話画面のタブが開いて前に出て、3列の画面が描ける
2. 起こし直すと、タブが増えず同じタブが貼り直される
3. レポートのパスを押すと、ファイルのプレビューのタブに開く

E2E は今のまま Chromium だけで走らせ、WebKit の E2E は足さない。

理由:

- **cmux の口は cmux の中でしか打てない。** 操作口は cmux の中で起こしたプロセスだけを通すので、CI からもテストからも打てない。orca と同じく、アダプタは境界のテストのほかは自動テストに載せない（`orca-host.ts` の冒頭）
- **WebKit で見るのは描けることまで。** 対応ブラウザの決まり（`docs/requirements/purpose-and-scope.md` の 2.3）が、WebKit は描けることまでを見ると決めている。cmux の埋め込みブラウザで画面が描けることは、上の1で毎回見られる

採らなかった案:

- **Playwright の WebKit で E2E を足す**: 埋め込みブラウザと Playwright の WebKit は別の作りで、cmux で描けることの保証にならない。走らせる時間が増える
- **手で確かめるホストに足さない**: 利用者が主に使うホストになるので、開けることだけでなく使い回しまで見る

## 確かめていないことと確かめ方

cmux の画面を変える口は、この記録を書いた場で打っていない（利用者の画面にタブを足すため）。後段の実装で、cmux の中のターミナルから次を打って確かめる。

| 確かめていないこと                                                         | 確かめ方（cmux の中のターミナルで打つ）                                                                                                       |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `new-surface` の `--json` が新しいタブの `ref` を返すか、その欄の名前      | `cmux --json new-surface --type browser --pane <pane_ref> --url about:blank` の出力を読む                                                     |
| `--focus true` で新しいタブが前に出るか                                    | 上に `--focus true` を足して打ち、画面と `cmux tree` の `[selected]` を見る                                                                   |
| `navigate` で同じタブのページが替わり、タブが増えないか                    | 上で開いたタブに `cmux browser --surface <ref> navigate about:blank#2` を打ち、`cmux --json tree --workspace <ref>` のタブの数と `url` を見る |
| `close-surface` がブラウザのタブを `--force` なしで閉じるか                | `cmux close-surface --surface <ref>` を打ち、終了コードと `cmux tree` を見る                                                                  |
| `ref` が起こし直したあとも同じタブを指すか（一覧から引くので必須ではない） | tsukumo を2回起こし、2回の `cmux --json tree` で同じタブの `ref` を見比べる                                                                   |
| `cmux open` が相対パスをどこから解くか、`-` で始まるパスを引数と読まないか | `cmux open ./README.md --focus true` を作業ツリーの直下で打つ。`cmux open -- ./README.md` が通るかも打つ                                      |
| cmux の外から打ったときの終了コード                                        | cmux の外のターミナル（macOS のターミナル.app など）で `cmux tree; echo $?` を打つ                                                            |

`cmux open` のパスは、相対パスの解き方を確かめるまでは、アダプタの中で `process.cwd()` から絶対パスにしてから渡す。絶対パスは `/` で始まるので、`-` で始まる値を引数と読まれる心配も消える。

## ADR 0011・ADR 0015 との関係

- ADR 0011（ホストと中身を分ける）の「ホストの差し替えは現実的な選択肢」の、3つ目の実際のホストになる。ページの側は変えない
- ADR 0015（ホスト依存の操作は1つのポート）のポートの形（`showView` と `openFile`、`close` の付き方）は変えない。アダプタが Orca・cmux・既定のブラウザ・何も開かない `none` の4つになる。cmux の語彙（`surface`・`pane`・`workspace`・`ref`）はアダプタの中に閉じ、ポートに出さない
- 書き出した最終レポートを開く `openExportedFile` は、ホストに依らず `open` を使うまま

## 後段への申し送り

- **足す口**: `HostKind` に `cmux`、`readHost` の自動の順（論点 1）、`src/server/host/adapter/` に置く `cmux-host.ts`（`cmux` を呼ぶのはこのファイルだけ）、`src/wiring/host.ts` の `createHost` の分岐
- **打つコマンド**: `cmux --json tree --workspace <id>`・`cmux --json identify`・`cmux --json new-surface --type browser --pane <ref> --url <url> --focus true`・`cmux browser --surface <ref> navigate <url>`・`cmux close-surface --surface <ref>`・`cmux open <絶対パス> --focus true`
- **一覧の読み方**: `tree` の JSON の形が想定と違う要素は境界で弾く（orca の `orca-tab.ts` の `parseOrcaTabList` に当たる、純粋な読み取りの関数を分けて単体テストに載せる）
- **外部コマンドの許可**: `test/architecture/outside-world.test.ts` の `ALLOWED_COMMANDS` に `cmux` を足し、`cmux` を呼ぶファイルを `cmux-host.ts` 1つに縛る（利用者が承認済み）
- **文書**: `docs/readme/configuration.md` の `TSUKUMO_HOST` の行に `cmux` を足す
- 上の「確かめていないこと」を先に打ち、結果が違えばこの記録を直してから組む

## 誰が決めたか

cmux のホストを足すこと、`cmux` を起こしてよい外部コマンドに足すこと、ビューを cmux の埋め込みブラウザに、レポートのパスを `cmux open` で開くこと、`openExportedFile` を変えないことは、2026-11-29 に利用者が決めた。論点 1〜5 の形は、この記録を書いた実装役が cmux の help と、cmux の中から打てた読み取りのコマンドで決めた。
