# 開発サーバを起こすときに、mimalloc が解放した領域をすぐ返す設定を渡す（2026-12-19）

ステータス: 提案

決めた手を入れて測ったところ、下ろした状態の footprint が雑音の幅を超えて減らなかったので、実装は入れずに見送った。後段の実装で、この設定を `startUiDevServer` に入れて C5・C6 を2回ずつ測った（研究の文書の節「実装後の測り」）。C6 の GC 前の footprint は平均 222.2MB で、直しの前の 213.3MB より小さくならず、基準の 190.7MB を下回らなかった。IOAccelerator は平均 19.8MB 減り、設定は効いていたが、Malloc の札の揺れ（同じ条件の2回で 41.1MB の差）に埋もれた。「見直す条件」の1つ目に当たるので、設定は入れず、この ADR は決定の記録として残す。以下は見送る前の決定の本文。

**`--dev` で Vite を起こすとき、`startUiDevServer`（`src/server/view-server/adapter/build/ui-dev-server.ts`）は `import("vite")` の前に `process.env.MIMALLOC_PURGE_DELAY` を `"0"` にする（環境にすでに値があれば触らない）。値は消さずに置く。rolldown と oxc-transform-react のネイティブのバインディングが持つ mimalloc は、読み込みの時にこの値を読み、解放した領域をすぐ OS へ返す。Vite を下ろしたあとに残る mimalloc の領域は約 21MB 減る。Vite を子プロセスで起こしてプロセスごと終える手と、下ろしたあとに GC を促す手は採らない。**

起こす・下ろすの判断（`ui-dev-server-lifecycle.ts`）、中継（`server.ts`）、下ろしたら起動のときの画面へ戻す振る舞い（`view-delivery.ts`）は変えない。
`--dev` なしの起動は Vite を読み込まないので、この設定も書かない。

この ADR は、Vite の遅延起動と下ろす動作を入れたときに範囲外にした「下ろしたあとに残るネイティブ領域」を扱う。同じときに範囲外にした「Vite を別プロセスへ分離すること」は、測ったうえで採らない。

## 何が困っていたか

2026-12-18 の計測（`docs/research/server-heap-breakdown-2026-12-18.md`）では、Vite を下ろしてから233秒後も footprint が 332.7MB あった。V8 の使用 125.5MB は強制 GC で 50.5MB に落ち、rolldown の mimalloc の領域（vmmap の IOAccelerator）80.1MB は強制 GC でも残った。利用者の `--dev` の2部屋（約11時間）は 290.3MB・383.7MB で、IOAccelerator が 64.0MB・131.9MB あった。

2026-12-19 に同じ条件で測り直した（同じ文書の節「下ろしたあとの残りを返す手の比べ」）。下ろしたあとの残り（C6 と C4 の強制 GC 後の差）は 76.6MB で、雑音の幅（22.6MB）を超えた。V8 の分は2回とも V8 が自分で回収していて、残りの主は IOAccelerator の 71.7〜71.8MB だった。IOAccelerator は下ろす前と233秒後で同じ値で、強制 GC でも減らない。

## 前提の裏取り

| 前提                                                              | 確かめた場所・コマンド                                                                          | 結果                                                                                                                                      |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| rolldown のバインディングは mimalloc を持ち、環境変数で設定を読む | `MIMALLOC_VERBOSE=1` でバインディング（rolldown 1.3.4）を読み込む                               | `v3.7.0`。`purge_delay` の既定は 1000ms、`os_tag` は 100（IOAccelerator の札）                                                            |
| oxc-transform-react のバインディングも mimalloc を持つ            | 同じ（`@oxc-transform-react/binding-darwin-arm64` 0.158.0）                                     | `v2.5.1`。`os_tag` は 100。読み込みは `@vitejs/plugin-react` が使うときで、`import("vite")` より後                                        |
| プロセスの中で書いた値を読む                                      | `process.env` に `MIMALLOC_PURGE_DELAY=0` と `MIMALLOC_VERBOSE=1` を書いてから `import("vite")` | `import` の途中で `purge_delay: 0` が出る                                                                                                 |
| 解放した領域の purge は、次の割り当てまで実行されない             | 今の作りの C6 で、下ろす前と233秒後と強制 GC 後の IOAccelerator を比べる                        | 3つとも同じ値（71.7〜71.8MB）。`purge_delay=0` では 47.7・53.3MB（推測を含む。mimalloc の中は読んでいない）                               |
| claude の子プロセスへ渡す環境は、起動の時の写し                   | `src/cli.ts` の `readConfig({ ...process.env })`、`sdk-query-seed.ts` の `inheritedEnv`         | 起動のあとに `process.env` へ書いた値は、SDK の子プロセスに渡らない                                                                       |
| 設定を入れても HMR と下ろす振る舞いは変わらない                   | 疑似セッションの `--dev` の写しで `[vite] connected`・`hot updated`・下ろしたあとのページを見る | 繋がり、差分が当たり、下ろすと `/assets/ui.js` のページへ読み込み直した。ページを配ってから表が出るまでは 2.4・2.5 秒（今は 2.3・2.4 秒） |

## 決めたこと

### 1. 手

- 測る前に決めた規則で選んだ。R（下ろした状態の削減。今の作りの C6 − 手の C6、GC 前の footprint、2回の平均）が 22.6MB を超え、O（動いているあいだの上乗せ。手の C5 − 今の作りの C5、GC 後の footprint、2回の平均）が R より小さい手が通る
- 通ったのは mimalloc の purge を即時にする手だけだった（R 25.3MB・O −7.9MB）。数は研究の文書の節「手の決定と規約との照合」にある
- `startUiDevServer` が `import("vite")` の前に `MIMALLOC_PURGE_DELAY` を `"0"` にする。利用者が環境に値を置いていれば、その値を使う
- 値は `import` のあとも消さない。oxc-transform-react のバインディングは `import("vite")` より後に読み込まれるので、消すとそちらの mimalloc が設定を読まない

### 2. HMR・経路の表に無い要求・下ろす振る舞い

- Vite は今のまま同じプロセスの中で middleware mode で動く。経路の表に無い要求を `ui.devServer.handle` へ回す形、HMR の WebSocket（`/vite-hmr`）を `yieldsUpgrade` で譲る形、`retire` が `refresh` の `page` を押して起動のときの画面へ戻す形は変えない
- 下ろす動作は今の `close`（`vite.close()`）のまま。GC は促さない

### 3. 規約への対し方

- `.oxlintrc.json` の `no-restricted-properties`（`process.env` を読むのは `cli.ts` と `tsukumo-home.ts` だけ）は、許すファイルに `ui-dev-server.ts` を足す。書くのはネイティブのバインディングの割り当ての設定で、外部の入力を読む場所を増やすためではない。設定を読むのは読み込みの時の環境変数だけで、ほかの口が無い
- `cli.ts` で `--dev` のときに書く形は採らない。Vite を起こさない部屋の子プロセスにも起動から値が渡り、mimalloc の知識が Vite を読み込む場所から離れる
- ネットワークの読み込み（`server.ts` だけ）、`test/architecture/outside-world.test.ts` の起こすコマンドと `listen` の宛先、`docs/architecture/conversation-safety.md` の会話内容と安全の表、`.dependency-cruiser.cjs` の `CHILD_PROCESS_FILES` には当たらない。ファイルもコマンドも受け口も足さない
- Vite を起こしたあとに `process.env` から環境を作る子プロセス（`git`・`tw` など）は、この値を受け継ぐ。mimalloc を持つものは解放した領域を早く返し、持たないものは読まない

### 4. 子プロセスの手の分担と起こし方（採らない）

子プロセスの手は採らないので、親と子の分担・子の起こし方・失敗の写し方は決めない。試作で確かめた形を、見直すときの出発点として残す。

- 形: 寿命と IPC は `ui-dev-server.ts`、親のネットワーク（経路の表に無い要求の中継と `/vite-hmr` の upgrade の中継）は `server.ts`。子の入口は Vite を middleware mode で起こし、自分の `node:http` を `BIND_HOST` で listen する。子は `spawn(process.execPath, [子の入口])` で起こす（`fork` は親の `execArgv` を写す）
- 起動トークンは子へ渡さない。`transformPage` は `pathname` だけを渡し、中継は `Referer` を落とす。試作では、子へ届いた要求 1484 件と upgrade 1件に、起動トークンと `Referer` は無かった
- 親を通したページで `[vite] connected`・`hot updated` が出て、サーバ側を変えると起動のときの画面へ戻り、子が `code=0` で終わった

## 失うもの

- 効き目は小さい。R の 25.3MB は規則の 22.6MB を 2.7MB だけ上回る。効き目の本体は IOAccelerator の 18.4〜24.1MB で、footprint の比べでは Malloc の揺れ（同じ条件の2回で最大 66.6MB）に埋もれうる
- 下ろしたあとも IOAccelerator が 47.7〜53.3MB 残る。rolldown のスレッドが持つページか生きた割り当てと見られ（推測）、この手では返らない
- rolldown と oxc のバインディングが mimalloc を持ち、環境変数から設定を読むことに頼る。割り当て器を替えたり、環境変数を読まない作りにしたりすると、黙って効かなくなる
- Vite が動いているあいだも、解放のたびに OS へ返す。ページを配ってから表が出るまでの時間は変わらなかったが、HMR の1回ごとの時間は測っていない
- 2026-12-18 の C6 のように V8 が Vite のモジュールグラフを残す回には効かない。測り直しの4回では起きなかった

## 採らなかった案

| 案                                                        | 採らなかった理由                                                                                                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 下ろしたあとに GC を促す（`HeapProfiler.collectGarbage`） | R −20.3MB。今の作りでも、下ろしたあとに V8 が自分で GC を起こしてモジュールグラフを回収していた。IOAccelerator は GC で減らない                                           |
| Vite を子プロセスで起こし、プロセスごと終える             | R 83.0MB だが O 107.2MB。下ろした状態は Vite を起こさない親の水準へ戻るが、動いているあいだは Node をもう1つ起こす分（子だけで GC 後 260.8〜272.5MB）が乗り、削減を上回る |
| `worker_threads` で起こして終える                         | 測っていない。親の `httpServer` を worker へ渡せず子プロセスの手と同じ中継が要り、mimalloc の領域はプロセス全体の割り当てなので worker を終えても返らない見込み（推測）   |
| `import("vite")` のあとに値を消す                         | oxc-transform-react のバインディングは後から読み込まれ、設定を読まない                                                                                                    |
| `cli.ts`・`package.json` の `dev`・起動の旗で渡す         | `cli.ts` は Vite を起こさない部屋の子プロセスにも起動から渡す。`package.json` の `dev` の環境変数は claude の子プロセスにも渡る。起動の旗は `--dev` なしの経路も通る      |

## この ADR が改めるもの

- `src/server/view-server/adapter/build/ui-dev-server.ts` の `startUiDevServer`（`import("vite")` の前に設定を書く）と頭のコメント
- `.oxlintrc.json` の `process.env` を許すファイル
- `docs/architecture/build/prebuild-and-hmr.md`「作り直しを押す仕組み」の、下ろしたあとに何が返り何が残るかの記述

直すのは後段の実装のタスク。

## 見直す条件

- 後段の実装のあとの C6 の計測で、下ろした状態の footprint が直しの前より雑音の幅を超えて減らなければ、設定を外す
- rolldown・oxc のバインディングを上げたら、`MIMALLOC_VERBOSE=1` で割り当て器と `purge_delay` の読みを確かめる。割り当て器が替わっていたら測り直す
- V8 が下ろしたあとに Vite のモジュールグラフを残す回が利用者の部屋で見つかったら、GC を促す手を足すかを測って決める
- 子プロセスの上乗せ（O）が下ろした状態の削減（R）を下回る条件が出たら（Vite の常駐が重くなる、子を軽く起こせるなど）、子プロセスの手を測り直す
