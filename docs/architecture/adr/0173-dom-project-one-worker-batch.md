# 検証の単体の `dom` project を隔離なし・worker 1つの1回の実行にし、持ち越しの経路を共通の後始末と自動の振り分けで断つ（2026-12-25）

ステータス: 採用

**単体の `dom` project は、`isolate: false`・`fileParallelism: false`・`sequence.groupOrder: 1` で worker 1つの1回の実行要求にし、`node` project を `sequence.groupOrder: 2` へ移して最後に流す。前のファイルからの状態の持ち越しは、落ちたファイルでなく経路ごとに断つ。store の記録・時計の関数・storage・`document.body`・Astryx の入力の手段の記録の5つは、共通の準備 `test/dom-setup.ts` の後始末で断つ。持ち越すと効かなくなる差し替えを書いたファイルは、`node` project と同じ `WORKER_STATE_REWRITE` の自動の振り分けで、新しい `dom-isolated` project（組の順 0）へ回す。どちらにも当たらない経路が見つかったときだけ、持ち越させた側のファイルを経路つきの明示の表で `dom-isolated` へ回す。**

この ADR は ADR 0158 のうち、`node` project の組の順（`groupOrder: 1`）と、`dom` project を worker の数が CPU からの数になる project に数えることを置き換える。
`node` project を worker 1つの1回の実行要求にすること・単体と E2E の worker の数の決め方は変えない。
`docs/coding-standards/test.md` の「`dom` project は、ストアや document の持ち越しで順によって落ちるファイルがあるので隔離したまま走らせる」の決定も改める。

## 何が困っていたか

- `dom` project（`DOM_TEST_FILES` の 629 ファイル）は forks・隔離ありで、ファイルごとに worker を起こし、happy-dom の環境と React・Astryx の import をやり直していた。登録時（2026-12-25）の `--project dom --maxWorkers=4` の直打ちは 97 秒で、Duration の内訳は import 44%・environment 21%
- 隔離なし・worker 1つにすると直打ちは 48 秒になったが、前のファイルの状態を持ち越して 32 ファイル 102 件が落ちた。落ちるファイルは順で変わる。vitest 5.1.2 の `BaseSequencer.sort` は前回落ちたファイルを先頭へ回すので、落ちた側の一覧は閉じない

下の論点は書き手が決めた（2026-12-25。利用者には聞いていない）。

## 計測

機は Apple M4（10 コア）・16GB。記録はリポジトリに置かない。GB は 1024 の累乗で数える。

### 持ち越しの経路（直打ち）

`pnpm exec vitest run --project dom --silent --no-isolate --no-file-parallelism` を、既定の順・`--sequence.shuffle.files --sequence.seed=3468`・同じく seed 1225 の3つの順で、全件と、`WORKER_STATE_REWRITE` に当たる 47 を除いた形とで計6回打った。落ちたファイルは1回あたり 20〜53、6回で延べ 81。

持ち越させた側は、落ちた回の順を固定して打ち直す道具（vitest の Node API で `BaseSequencer` を差し替え、渡したファイルの列をそのまま流す）で二分探索し、2ファイルの組で再現させて特定した。
経路は、`test/dom-setup.ts` に後始末を一時的に足して同じ順で打ち直し、落ちたファイルが消えるかで確かめた。

| 経路                    | 何が残るか                                                                                                                                                                                                                                 | 持ち越させた側                                                                                   | 落ちたファイル                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| P1 store の記録         | `test/dom-setup.ts` の `createdStores`（`vi.hoisted`）は、準備のファイルを読み直すたびに新しい配列になる。前のファイルが評価したモジュールの store は前の配列に残り、後のファイルの `afterEach` が初期状態へ戻さない                       | store を作るモジュールを先に評価し、初期状態から動かしたファイル全般                             | 26（画面の切り替え・コマンドパレット・作業の帯・タスクの一覧など）                                 |
| P2 時計の関数           | `vi.useFakeTimers()` のあとに `vi.spyOn(globalThis, "setInterval")` を張ると、`afterEach` の `vi.useRealTimers()` のあとで `restoreMocks` が偽の `setInterval` を `globalThis` へ書き戻す。後のファイルの `waitFor` の見回りが動かなくなる | `test/browser/stores/clock.test.tsx`（時計の関数に spy を張るのはこの1ファイル）                 | 29（成果・日記・トークン消費・キャラクターの画面のフックなど。`loading` のまま待ちの上限に当たる） |
| P3 storage              | `localStorage` に書いた鍵                                                                                                                                                                                                                  | `turn-speech-pin.test.tsx`（`tsukumo-outline-panel:v1`）                                         | 1（`report-outline.test.tsx`）                                                                     |
| P4 `document.body`      | `@astryxdesign/core` の `useAnnounce` がモジュールに持つ読み上げ領域（`data-astryx-live-region`）の2つ。role status・alert の要素が増える                                                                                                  | 読み上げるファイル全般（特定したのは `command-palette-setting.test.tsx`・`shots-leaf.test.tsx`） | 4（`visually-hidden.test.tsx`・`diary-notice.test.tsx` など）                                      |
| P5 入力の手段の記録     | Astryx の `utils/interactionModality` が `document` に置く記録。pointer の事象のあと、focus で開く Tooltip が開かない                                                                                                                      | pointer の事象を起こすファイル全般（特定したのは `conversation-layout.test.tsx`）                | 1（`tooltip.test.tsx`）                                                                            |
| P6 効かなくなる差し替え | 前のファイルが評価済みのモジュールに、後のファイルの頭の `vi.mock` が効かない。`vi.stubGlobal` の戻し忘れも次のファイルへ残る                                                                                                              | `WORKER_STATE_REWRITE` に当たる 47 ファイル                                                      | 21（すべて 47 に入る。`session-connection.test.tsx` の「接続が張られていない」22 件など）          |

- 47 を除き、P1〜P5 を後始末で断った回は、seed 3468・1225・7・2026 と既定の順の5回とも 582 ファイルが通った。除かない回に残った落ちは、全部 47 のファイルだった
- 見込みの経路のうち、`src/browser/lib/query-client.ts` の `queryClient` のキャッシュ・URL（`setPageUrl`）・偽の時計の入れっぱなし・`document.head` は観測されなかった。P1 を断った上で `vi.useRealTimers()`・`queryClient.clear()`・storage・URL の後始末を足しても、seed 2つとも落ちたファイルは減らなかった
- 順を混ぜた回の Duration は 102〜146 秒で、既定の順の 38〜45 秒より長い。P2 の落ちが1件ずつ待ちの上限まで待つためで、P2 を断つと同じ seed で 50 秒前後になった

### `check --full` の比較（今の形と候補を交互に2回ずつ）

候補は、計測のあいだだけ `vitest.config.ts` を書き換えた形。`dom` を `isolate: false`・`fileParallelism: false`・`sequence: { groupOrder: 1 }`、`node` を `sequence: { groupOrder: 2 }` にし、隔離の群を `dom-isolated`（組の順 0）に置いた。
`test/dom-setup.ts` の後始末を入れない代わりに、隔離の群を 112 にした上限の形にした。内訳は 47、上の6回で落ちた 47 の外の 60、持ち越させた側の4、同じ組の順の直打ちで新たに落ちた1。
3秒ごとに `top` の物理フットプリントと `sysctl -n vm.swapusage kern.memorystatus_level` を取り、`check` の子孫を単体と E2E の段に振り分けた。スワップの増分は、開始前の4標本の平均から `check` の間の最大までの差。

| 回       | 開始前の level | E2E の worker の数 | check・単体の Duration・E2E | 単体の合計のピーク | スワップの増分 | 結末 |
| -------- | -------------- | ------------------ | --------------------------- | ------------------ | -------------- | ---- |
| 今の形 1 | 67.8           | 4                  | 252 秒・239.66 秒・2.7 分   | 2.50GB             | +0.00GB        | 通過 |
| 候補 1   | 69.0           | 4                  | 191 秒・179.87 秒・2.6 分   | 2.41GB             | +0.00GB        | 通過 |
| 今の形 2 | 68.0           | 4                  | 250 秒・237.92 秒・2.7 分   | 2.38GB             | +0.00GB        | 通過 |
| 候補 2   | 68.0           | 4                  | 187 秒・174.60 秒・2.6 分   | 2.36GB             | +0.00GB        | 通過 |

- 錠の待ちは4回とも無く、E2E の worker の数はそろった。level の最小は 56〜58
- 候補の1回目の前に、`vitest.config.ts` の整形の差で `format:check` が落ちた回（重い段が走らず 13 秒）があった。数えずに、整形して打ち直した
- 1回目の前に、根の `.check-record.json`（記録の木が今の木と同じで、通った段を飛ばす）を作業ツリーの外へ移した。交互に打つので、2回目以降は記録の木が前の回の木になり、飛ばしは起きない

### 組ごとの区間（直打ち。`--maxWorkers=4`・E2E なし・各1回）

| 形     | 組 0（worker 4）                                     | `dom`（組 1）                 | `node`（最後の組） | 合計     |
| ------ | ---------------------------------------------------- | ----------------------------- | ------------------ | -------- |
| 今の形 | 0〜97.5 秒（`dom` の 629 ファイルを含む）            | なし                          | 97.6〜177.6 秒     | 177.6 秒 |
| 候補   | 0〜55.2 秒（`dom-isolated` の 112 は 10.8〜35.4 秒） | 55.2〜68.8 秒（517 ファイル） | 68.8〜128.7 秒     | 128.7 秒 |

- 候補の単体は、組 0 の `node-isolated`・`convention` と、最後の `node` が大半を占める。`dom` の 517 ファイルは 14 秒だった
- 隔離の群は組 0 の終わりを決めていない。群を 112 から 47 に縮めても、単体の所要はほぼ変わらない見込み（推定）

## 決めたこと

### 判定

測る前に次の判定を決めていた。ε は、同じ形の2回の単体の段の所要の差のうち大きいほう。

- 候補を採る: 単体の段の所要の平均が今の形より max(2ε, 20 秒) 以上短い。単体の合計のピークの最大が今の形の最大 + 1.0GB 以下。候補の2回とも、スワップの増分が 0.2GB 未満か今の形の大きいほう以下で、`check` が通る
- 当てはめ: ε は今の形 1.74 秒・候補 5.27 秒で 5.27 秒。平均は 238.79 秒 → 177.24 秒で 61.55 秒短く、閾値の 20 秒を超えた。ピークの最大 2.41GB は 3.50GB 以下。スワップの増分は2回とも +0.00GB。`check` は2回とも通った。候補を採る

### 論点 1: 落ちるファイルは、経路ごとに断つ

分類の主キーは、落ちたファイルでなく持ち越しの経路にする。落ちるファイルは順で変わるが、経路は順によらない。1つ断てば、その経路の落ちは順によらず消える。

| 経路                    | 断ち方                                                                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1 store の記録         | 共通の後始末。`createdStores` を `globalThis` に置き、どのファイルの `afterEach` も、前のファイルが評価したモジュールの store まで初期状態へ戻す                 |
| P2 時計の関数           | 共通の後始末。準備のファイルを最初に読んだときに `setTimeout`・`setInterval`・`clearTimeout`・`clearInterval` を `globalThis` に控え、ファイルの終わりに書き戻す |
| P3 storage              | 共通の後始末。ファイルの終わりに `localStorage`・`sessionStorage` を空にする                                                                                     |
| P4 `document.body`      | 共通の後始末。ファイルの終わりに `document.body` を空にする。`useAnnounce` は領域の `isConnected` を見て足し直す                                                 |
| P5 入力の手段の記録     | 共通の後始末。ファイルの終わりに Tab の `keydown` を `document` へ送り、初期と同じ keyboard に戻す                                                               |
| P6 効かなくなる差し替え | 自動の振り分け。`WORKER_STATE_REWRITE` に当たる `dom` のファイル（今 47）を `dom-isolated` へ回す                                                                |

- P2〜P5 は、`afterEach` でなくファイルの終わり（準備のファイルの `afterAll`）で断つ。持ち越しはファイルの境で起き、ファイルの中の it のあいだで残す前提を変えないため。計測もファイルの終わりで断った
- 明示の表（持ち越させた側のファイル → 経路）は、共通の後始末にも自動の振り分けにも当たらない経路が見つかったときだけ置き、行ごとに経路を書く。落ちた側のファイルは置かない。持ち越させた側が共有に残る限り、別のファイルを落とすため
- 今は表に置く行が無いので、表は置かない。テストの直しも要らない
- 隔離の群は 47 で、629 ファイル中 582 が隔離なしで走る

### 論点 2: `dom` は組の順 1、`node` は組の順 2

- 組 0 は `dom-isolated`・`node-isolated`・`convention`（worker は CPU からの数）、組 1 は `dom`、組 2 は `node`。vitest は組を順に1つずつ流す
- `dom` と `node` を同じ組の順に置くと、vitest 5.1.2 の `groupSpecs` は、組の中で最初に並ぶ project（名前の順で `dom`）のファイルだけを1回の実行要求に束ね、`node` を1ファイル1要求に戻す。同じ組の順に書き換えた直打ちでは、`node` の worker 2つがヒープの上限（`Reached heap limit`）で SIGABRT になった（94 秒・node の合計のピーク 6.20GB）
- `node` を最後に残すのは、`docs/coding-standards/test.md` の「ほかの project が終わってから全ファイルを1回の実行要求で流す」を `node` について正しいまま残すため。所要の和はどちらの順でも同じ

### 論点 3: 単体の段と `check` 全体は約 62 秒縮み、ピークとスワップは変わらない

- 単体の段の Duration は平均 238.79 秒 → 177.24 秒、`check` は 251 秒 → 189 秒、E2E は 2.7 分 → 2.6 分（E2E の worker の数がそろった回どうし）
- 単体の合計のピークは 2.38〜2.50GB → 2.36〜2.41GB、スワップの増分は4回とも +0.00GB
- 直打ちの組 0 の区間は 97.5 秒 → 55.2 秒。worker 4 で走っていた `dom` の 629 ファイルが、`dom-isolated` の 35 秒と `dom` の 14 秒に分かれた
- `check` の中では、まだ単体（175〜180 秒）が E2E（約 156 秒）より約 20 秒長い。単体をさらに約 20 秒縮めると、`check` 全体は E2E で決まる
- 決めた形（隔離の群 47 と共通の後始末）は `check --full` で測っていない。計測した候補（112）との差は組 0 の中に収まる見込み（推定）で、後段の `check --full` で確かめる

### 論点 4: 隔離なしの群に、あとから順に依存するテストが入ったとき

- 移し先の決まり: 落ちたファイルから経路を特定する。前のファイルの列を固定の順で打ち直して二分探索し、2ファイルの組で再現させる。経路が論点 1 の共通の後始末か自動の振り分けに当たれば、その断ち方を直すか足す。当たらなければ、持ち越させた側のファイルを明示の表へ経路つきで足す。落ちた側を表へ足さない
- 見つけ方: 持ち越しで落ちたファイルは、`BaseSequencer.sort` が次の回に先頭へ回すので通り、揺れに見える。同じ木の打ち直しで通ったテストは `flaky-ledger.jsonl` に載る。`dom` のファイルが載ったら、持ち越しを先に疑う
- 検査は足さない。順を混ぜた回を `check` に足すと、単体の段が2回ぶんになる。5つの後始末と自動の振り分けで、混ぜた4つの順と既定の順が全部通った
- worker が1つ落ちると、`dom` の残りのファイルは流れない（ADR 0158 の `node` と同じ）

## 実装の形（書き換えは後段が行う）

```ts
// vitest.config.ts
const DOM_REWRITING_TEST_FILES = globSync(DOM_TEST_FILES).filter((file) =>
  WORKER_STATE_REWRITE.test(readFileSync(file, "utf8")),
)
// dom: include は DOM_TEST_FILES、exclude は DOM_REWRITING_TEST_FILES。isolate: false・fileParallelism: false・sequence: { groupOrder: 1 }
// dom-isolated: include は DOM_REWRITING_TEST_FILES。environment・environmentOptions・setupFiles は dom と同じ。組の順は既定（0）
// node: sequence: { groupOrder: 2 }。ほかは変えない
```

- `test/dom-setup.ts`: `createdStores` の `vi.hoisted` は `globalThis` の配列を引き、無ければ置く。時計の関数4つは、`globalThis` に控えが無いときだけ控える。準備のファイルの `afterAll` で、時計の関数の書き戻し・`localStorage` と `sessionStorage` を空にする・`document.body` を空にする・Tab の `keydown` を送る、の4つを行う
- `test/architecture/test-isolation.test.ts` の `HAND_WRITTEN_TEARDOWN_FILES`（`rtlCleanup` 301・`storeReset` 77・`restoreAllMocks` 50）は共通の準備のファイルを数えないので、後始末を足すだけなら変わらない。テストのファイルに書いた手書きの後始末を消すなら、後段で数え直す
- 明示の表を置くときの形は `Record<持ち越させた側のファイル, 経路>` を `satisfies` で検査し、`dom` の `exclude` と `dom-isolated` の `include` に `Object.keys` を足す

## 変わる文（書き換えは後段が行う）

- `docs/coding-standards/test.md` の「単体の `node` project はファイルごとの隔離を外して走る（`isolate: false`）」の項
  - 題: `dom` project も含む形へ
  - 「`dom` project は、ストアや document の持ち越しで順によって落ちるファイルがあるので隔離したまま走らせる。」: `dom` も worker 1つの1回の実行要求で走ること、差し替えを書いたファイルは `dom-isolated` へ移ること、持ち越しの5つの経路は共通の準備（`test/dom-setup.ts`）がファイルの終わりに断つこと、新しく落ちたときの移し先の決まり（論点 4）
  - 「worker は1つで、ほかの project が終わってから全ファイルを1回の実行要求で流す（`fileParallelism: false`・`sequence.groupOrder: 1`。ADR 0158）。」: `node` は `groupOrder: 2`、`dom` は `groupOrder: 1`（ADR 0173）
- `docs/architecture/testing/e2e-run.md`
  - 「`check` が空きメモリに合わせて減らすのは E2E だけで、単体の `node` project は worker 1つ（下の worker の数）。」: `dom` と `node` の2つが worker 1つ
  - 「単体の `node` project のファイルごとの隔離と、隔離したまま走らせるファイルは `docs/coding-standards/test.md` の「単体の `node` project はファイルごとの隔離を外して走る」の項に従う。」: 項の題の変更に合わせる
  - 「単体の `node` project は `--maxWorkers` によらず worker 1つ（`fileParallelism: false`。`docs/coding-standards/test.md`）。」と「上書きでも `node` project は worker 1つ。」: `dom` も
  - 「単体は `dom`・`node` の2つの project に分け、」: `dom-isolated` を含む分け方へ
- `docs/readme/configuration.md` の `TSUKUMO_CHECK_WORKER_BUDGET` の行の「指定しても単体の `node` project は worker 1つ」: `dom` も
- `vitest.config.ts` の `dom` の上のコメント「分離を外すと、ストアや document の持ち越しで順によって落ちるファイルがあるので、分離したまま走らせる。」と、`node` の上のコメントの「ほかの project のあとに流す `groupOrder: 1` を足す」

## 失うもの

- `dom` の 582 ファイルが、1つの worker のモジュールの記録・グローバル・`document` を共有する。後始末で断っていない経路の持ち越しは、順によって落ち、次の回に通って揺れに見える
- worker が1つ落ちると、`dom` の残りのファイルは流れない。1回の実行要求なので、1ファイルのヒープ不足や止まらない処理が残り全部を止める
- vitest の内部の振る舞い（`groupSpecs` の束ね方・`BaseSequencer.sort` の順）に依る。版上げで束ねなくなると、`dom` の全ファイルが worker 1つの1ファイル1要求になり、保持が積み上がる見込み（推定。ADR 0158 の `node` と同じ形）
- P4・P5 の後始末は、Astryx の内部（`useAnnounce` が `isConnected` を見て足し直すこと・`interactionModality` が keydown で keyboard に戻ること）に依る。Astryx が変えると、後始末が黙って効かなくなる
- 計測は1台・各2回。決めた形（隔離の群 47）は `check --full` で測っていない

## 採らなかった案

- **落ちた側のファイルを一覧にして隔離の群へ回す**: 一覧が順で変わり、閉じない。登録時に 47 を除くと `draft-sort-sheet.test.tsx` が新たに落ち、この計測でも隔離の群を広げた直打ちで `inquiry-draft-session.test.ts` が新たに落ちた
- **`dom` と `node` を同じ組の順に置く**: 論点 2
- **`dom` と `node` を別の vitest のプロセスに分けて並べて流す**: `check` の段の形が変わり、vitest の本体（約 1.1GB）が1つ増える。測っていない
- **P2 を `clock.test.tsx` の直しで断つ**: 同じ形の spy を新しく書くと、落ちるのは後に並ぶ `waitFor` のファイルで、原因の場所から遠い
- **P5 を `tooltip.test.tsx` の直しで断つ**: 持ち越させた側は pointer の事象を起こすファイル全般で、初期の keyboard を前提にするテストを新しく書くたびに落ちる
- **後始末を `afterEach` に置く**: it のあいだで残す前提（ファイルの頭で書いた storage など）を変える。持ち越しはファイルの境で起きるので、ファイルの終わりで足りる
- **順を混ぜた回を検証に足す**: 論点 4
- vm 系の pool と、`dom` の隔離なし・worker 2 以上: 登録時の計測で 18.3GB・10.7GB に膨らんだ

## この ADR が改めるもの

- ADR 0158 のステータス（`一部置き換え（→ 0173）`）
- `vitest.config.ts` の `dom`・`node` project と、新しい `dom-isolated` project
- `test/dom-setup.ts` の後始末
- `docs/coding-standards/test.md` の隔離の項
- `docs/architecture/testing/e2e-run.md` の worker の数と project の分け方の項
- `docs/readme/configuration.md` の `TSUKUMO_CHECK_WORKER_BUDGET` の行

## 見直す条件

- `flaky-ledger.jsonl` に `dom` のファイルが 28 日で 3 件を超えて載ったら、順を混ぜた回を定期に打つか、持ち越しの検査を足すかを決め直す
- vitest の版上げのあと、単体の出力で `dom` が1つの塊で流れなくなるか、`dom` の worker がヒープ不足で落ちたら、`groupSpecs` の束ね方が変わったとみて決め直す
- Astryx の版上げのあと、`tooltip.test.tsx` か「role status・alert が複数」で `dom` のファイルが落ちたら、P4・P5 の後始末を確かめ直す
- 単体の段が E2E より短くなったら、単体をさらに縮める案は `check` 全体を縮めない
