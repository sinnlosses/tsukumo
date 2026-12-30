# テスト: E2E の走らせ方

ステータス: **正典**。入口は `docs/architecture/testing.md`（テストの全体）。

責務: E2E のランナーとブラウザ、配置先、`pnpm run check` の段と選び方、起こし方と後始末、場面の流し方、負荷の抑え方。
読む時: E2E を走らせる・足場や `check` の段を直すとき。
直す時: E2E の走らせ方・選び方・負荷の抑え方を変えたとき。

## テスト

### E2E の走らせ方

- **ランナーは `@playwright/test`**（設定は `playwright.config.ts`。`testDir` は `test/e2e`、`testMatch` は `*.test.ts`、`timeout` 60 秒、`expect.timeout` 15 秒、`retries` 0、`workers` は `"40%"`。単体テストは Vitest のままで、ランナーは共有しない。ADR 0044）。ブラウザは `playwright-core` の `chromium`
  （`channel` を渡さない headless。Playwright 同梱の `chromium-headless-shell`を
  `pnpm exec playwright-core install chromium-headless-shell` で入れる）。WebKit（Safari のエンジン）でしか起きない入力欄の振る舞いを見るファイルだけ、
  ファイルの頭の `test.use({ browserName: "webkit" })` で同梱の `webkit` を使う（`browserName` は worker 単位の値なので `describe` の中には置けない。
  同じ手順を Chromium でも流すときはファイルを2つに分け、手順を共通のファイルに置く。`pnpm install` の `prepare` が `chromium-headless-shell` と `webkit` を入れる）。**製品版の Google Chrome
  （`channel: "chrome"`）は使わない。起こすたびにデータ保護キーチェーンへ鍵（`com.google.Chrome.unexportable-keys`）を
  2〜5件足し、複数の tsukumo が回すと secd が高負荷になる**。**新しい外部コマンドは足さない**
- **入口 `scripts/dev/e2e.ts` は組み立てのあと `playwright test` を起こす。**
  `check` は E2E の段に Playwright 本来の旗（`--workers`・`--max-failures`・`--reporter=list,json`）を渡し、JSON の出力先は環境変数 `PLAYWRIGHT_JSON_OUTPUT_FILE` で渡す。
  入口は引数を Playwright へそのまま渡し、`scripts/dev/lib/check-failure.ts` が Playwright の JSON（`suites`・`stats`）を直接読む。
  `playwright.config.ts` は選び方の足場の根（`HARNESS_ROOTS`）に入っているため、変えると `check` の E2E は全件になる
- **配置先は `test/e2e/<シナリオ>.test.ts`**（1ファイル = 1つの機能のまとまり。E2E は1つのファイルの
  振る舞いではないので、`src/` の写しの構成には従わない）
- **`pnpm run check` の中の別の段にする**（`pnpm run test` は既定の設定が `test/e2e/` を外し、E2E は
  `pnpm run test:e2e` が `playwright.config.ts` で走らせる）。時間切れの既定を E2E の段だけ延ばし、単体テストを
  1ファイル走らせるときに Chrome を要らないままにするため。`pnpm run check` は軽い段（typecheck・lint・architecture-map・format:check・token-limit）と
  重い段（単体と E2E）を並べて走らせ、1つが落ちると残りを止める。型のプログラムを読む typecheck と lint はこの順に直列に走らせ、組の結果が確定してから重い段を同時に起こす（型の組が落ちたら、重い段は子を起こさずに止めた段になる）。**`--full` でない `check` の単体の段は、変えた `src/`・`test/`・`scripts/` のファイルに関連するテスト
  （`vitest related`）と規約のテストだけ**（`vitest related` は引数を変えたファイルとして読みディレクトリを展開しないので、
  規約のテストのうち `test/architecture/` は中のテストファイルを1本ずつ名指しして渡す。`vitest related` は import しか辿らないので、変えたファイルのパスを本文に文字列で含むテスト（`readFileSync` で読むものなど）も `scripts/dev/lib/path-literal-test.ts` で選んで足す。設定だけの変更と `--full` は全件。`vitest.config.ts` の `globalSetup`・`setupFiles` に挙がるファイルはどのテストからも import されず辿れないので、同じ一覧を `test.forceRerunTriggers` にも載せ、変えたときは `vitest related` が全件を返す）。**型のプログラムを読む段（typecheck と lint の直列の組）と重い段（単体と E2E）は、`--full` の有無と E2E の選び方によらず、共有の git dir の錠 `verification-lock` を1回占有し、同じ占有の中で型の組 → 重い段の順に起こし、作業ツリーをまたいで同時に1本だけ走らせる**
  （`scripts/dev/lib/verification-lock.ts`。ADR 0146・0156。`proper-lockfile` が占有し、錠の中の段の結果が全部確定したら解放する。
  持っている間は更新時刻を `staleMs`（15 分）の半分おきに書き直すので、15 分を超えて走っても奪われない。
  更新が 15 分止まった錠だけを、持ち主がいない残りとみなして奪い、占有し直す。待つ知らせは待ち始めに1行（最大の待ち分を添える）出し、30 分を超えたら錠の中の段ごとに理由とパスを出して落とす。
  軽い段（architecture-map・format:check・token-limit・文書の検査）は待たせず、文書だけの変更は錠を取らない。
  `tw step` の検査（`pnpm run step-check`）は token-limit のあとの typecheck・lint・本番ビルド・関連の単体を、撮り直し（`pnpm run test:e2e:update`）は `test:e2e` を、同じ錠の中で打つ）。
  理由は3つの測定。E2E の全件が2つ重なると、単独や単体と並べたときには通る `chat-restored-history` が 6 回中 6 回落ちた
  （最大プロセスは 6〜8 から 12 に増え、1分の平均負荷は 11 から 13〜23 に上がった。
  落ちた原因は、切り替え先が流し直す場面を撮る時点が、負荷で場面の途中に前後したこと。
  いまの `chat-restored-history` は、切り替え先の流し直しが終わる `turn-finished` まで待ってから撮る）。
  型の組は1本で約 2.7GB（`tsc`）と約 4.1GB（`oxlint --type-aware`）を使う。
  検証1本でも 16GB の機の空きメモリが 0.1GB まで減り、別の作業ツリーの検査が重なるとスワップが 4GB 増えた。
  **並べた段のどれかが落ちたら、まだ走っている段へ `SIGTERM` を送って止める**（自分が起こした子の pid だけ。
  落ちると分かっている段の待ちを延ばさないため。最後の行に「落ちた段」と「止めた段」を分けて出す）。
  **E2E の段には `--max-failures=3` を付ける**（揺れる E2E が整理されるまでの値）。撮り直し（`test:e2e:update`）には付けない。
  **ファイルを渡さない `pnpm run test:e2e` は全件なので、環境変数 `TSUKUMO_E2E_FULL=1` が無ければ終了コード 2 で止める**
  （入口は `scripts/dev/e2e.ts`。`check` と `test:e2e:update` が立てて通す。1本だけ流すときは
  `pnpm run test:e2e test/e2e/<ファイル>.test.ts` と書き、`--` を前に置かない。置くと絞り込みが効かず全件になる）。
  ひとつの実行の負荷は
  worker の数（E2E は `workers`、単体は `maxWorkers`）で抑える。E2E の1本は Playwright のワーカーに加えて
  Chrome と `node src/cli.ts` を起こすので、実際に走るプロセスは worker の本数を大きく超える。
  E2E の設定は `workers: "40%"`、単体テスト（`vitest.config.ts`）も `"40%"` で、2つ合わせて
  コア数の 80% を上限にする（10 コアで各 4、単体 98 秒・E2E 65 秒前後）。`check` が空きメモリに合わせて減らすのは E2E だけで、単体の `dom`・`node` の2つの project は worker 1つ（下の worker の数）。
  単体の `dom`・`node` project のファイルごとの隔離と、隔離したまま走らせるファイルは `docs/coding-standards/test.md` の「単体の `dom`・`node` project はファイルごとの隔離を外して走る」の項に従う。同じファイルの it 間にスパイが残らないよう、`restoreMocks: true` を設定に入れている。
  環境変数やグローバルを書き換えるテストは、自分で戻す。
  **macOS の `check` は段を起こす前に `caffeinate -i -s -w <自分の pid>` を1つ起こし、自分が終わるまでスリープを止める**（スリープで E2E の段が一斉に時間切れになるため。macOS 以外では起こさない。`-s` は AC 電源のときだけ効く）。
  **`check` は単体に `--maxWorkers=<n>`、E2E に `--workers=<n>` を渡す。単体の数は空きによらず CPU からの数、E2E の数は最初の重い段を起こす直前（錠の中・型の組のあと）に空きメモリを1回読んで決める**
  （`scripts/dev/lib/worker-budget.ts`。ADR 0156・0158。CPU からの数は `max(1, round(コア数 × 0.40))`（`maxWorkers: "40%"` が配る数と同じ。10 コアで 4）。
  E2E は `sysctl -n kern.memorystatus_level`（カーネルが保つ空きの割合）から総メモリの 33% を引いた量から、単体が同時に走るなら単体の量 1.6GB を先に引き、E2E の worker 1つあたりの量 0.4GB で割る。
  数は 1 以上で、CPU からの数を超えない。16GB・10 コアの機で単体と E2E が走るとき、E2E は空き 47% 以下で 1、48〜50% で 2、51〜52% で 3、53% 以上で 4。E2E だけなら 37% 以下で 1、38〜40% で 2、41〜42% で 3、43% 以上で 4。
  単体の `dom`・`node` project は `--maxWorkers` によらず worker 1つ（`fileParallelism: false`。`docs/coding-standards/test.md`）。
  macOS 以外と、読めなかったとき（`sysctl` の失敗・0〜100 の整数でない出力）は CPU からの数にする。決めた数と決めた元を `worker 単体 4（CPU 10 コア）・E2E 3（空き 52%）` のような1行で出す。
  環境変数 `TSUKUMO_CHECK_WORKER_BUDGET`（単体と E2E の合計の予算。正の整数。例: `TSUKUMO_CHECK_WORKER_BUDGET=4 pnpm run check`）を渡すと空きを使わず、単体と E2E のそれぞれに `floor(予算 / 2)`、最小 1 を配る。上書きでも `dom`・`node` project は worker 1つ。
  重い段は錠で1本ずつ走るので、空きと CPU はほかの検証と分け合わない）。
  **`check`・`step-check`・`test:e2e:update` の入口は、起動時に自分の nice 値を 10 にし、起動する子プロセスへ継承させる**
  （`scripts/dev/lib/verification-priority.ts`。CPU の取り合いでは、前面のアプリを検証より先に走らせる。ADR 0146）。
  単体は `dom`・`dom-isolated`・`node`・`node-isolated` などの project に分け、DOM のグローバルを借りる
  happy-dom の環境（`environment: "happy-dom"`）と `test/dom-setup.ts` は `dom`・`dom-isolated`（`test/browser/` と、DOM を描くほかの配置先のファイル）にだけ掛ける。
  `vitest.config.ts` の `DOM_TEST_FILES` に無いファイルが DOM を要するようになったら、そこへ足す
- **変えたファイルがすべて文書なら、`--full` でも段は `format:check`・`token-limit` と文書の検査（`pnpm run test:document`）だけになり、E2E は流れない。**
  選んだ段は `文書だけの変更のため…` の1行で出る（`scripts/dev/lib/check-stage.ts` の `planStages`）
- **E2E の全件は、`.github/workflows/ci.yml` の `e2e` ジョブが夜間に1回（`schedule`）走らせ、main の健全を外から確かめる。**
  全件の門は `TSUKUMO_E2E_FULL=1` を立てて通す。落ちたら Issue は起こさず、workflow の失敗で見る。
  push では、夜間のクラウドのブランチ（`claude/night-` で始まるもの。`docs/workflow/night-cloud.md`）だけで走らせる。main へ送る直前の `check --full` は変わらない
- **引数なしの `pnpm run check` は、変えたファイルから選んだ E2E のファイルだけを流し**、選んだもの
  （または全件に倒した理由のパス）を1行で出す。**全件は `pnpm run check --full` で、main へ送る直前
  （`tw ship` の送る前の検証コマンドと `scripts/dev/ship.ts`）に1回だけ流す**。選び方（`scripts/dev/lib/e2e-selection.ts`）は
  変えたファイル1件ごとに次の順で決め、1件でも全件なら全件にする（取りこぼすより遅いほうを選ぶ）
  - 文書・単体テスト・E2E から届かない `scripts/` などは選ばない。E2E ファイルはそれ自身、期待値は場面の
    名前を持つ E2E を選ぶ（場面の名前は E2E ファイルの構文木の文字列リテラルとテンプレートの頭から集める。
    `scenario:` に連結や呼び出しなど名前を決められない式を書いたファイルは、どの場面の持ち主にもなる）
  - import は構文木で読む（静的 import・`export … from`・`import("…")`・`require("…")`・
    `new URL("…", import.meta.url)`。`?raw` などのクエリは落として解決する）。式つきの `import()`・`require()`・
    `import.meta.glob`、クエリを落としても解決できない指定、構文エラーのファイルは、そこへ届く根からすべてのファイルに届くとみなす（以下の規則で全件や広い選び方に倒れる）
  - E2E の足場の根（`package.json`・`playwright.config.ts`・`scripts/dev/build-ui.ts` など）から import で
    届くファイルは全件。E2E ファイルから import で届くファイル（`test/e2e/room-fixture.ts` と、それが読む
    `scenario-open.ts`・`scenario-wait.ts`・`scenario-viewport.ts`、`test/e2e/task-room.ts`・`test/fixture/` など）は、届く元の E2E を選ぶ
  - `src/` は、サーバの入口 `src/cli.ts` から届けば全件（どの E2E もサーバ全体を起こす）。ブラウザだけが
    読むファイルは、領域の根（`scripts/dev/lib/e2e-watch.ts` の `E2E_REGION_ROOTS`）から届くかで領域を決め、
    E2E ファイルの `WATCHED_REGIONS` の宣言にその領域を持つ E2E を選ぶ。どの根からも届かない（アプリや会話の画面の枠）なら全件
  - どれにも当たらないパスは全件。E2E ファイルが宣言する領域が足りないと取りこぼすが、送る直前の全件で拾う。
    **E2E のファイルを足したら `WATCHED_REGIONS` を宣言する**（宣言が無いとどの領域の変更でもそのファイルを流し、
    取りこぼしは無いが選別が効かない）
  - 期待値を撮り直す `pnpm run test:e2e:update` も既定は同じ選び方で、`--full` で全件、ファイルを渡せばそのファイルだけ
- **同じ木で `pnpm run check` を打ち直すと（`--full` も）、前回通った段を1回だけ飛ばし、E2E は前回落ちたテストだけを流す**
  （記録はリポジトリの根の `.check-record.json`。鍵は作業ツリーの木と段の引数で、飛ばした次の回は流す。E2E の絞り込みは Playwright の `--last-failed` に任せ、
  テスト単位で絞る。`.last-run.json` は手で打つ `pnpm run test:e2e <別ファイル>` に上書きされて記録とずれるので、
  `check` の E2E の段だけ `PLAYWRIGHT_LAST_RUN_OUTPUT_FILE` で専用の `.check-last-run.json`〔`.gitignore` 対象〕に分ける。
  `--max-failures=3` が発火した回は、JSON の結果側で打ち切られたテストが「通った」ように見えるので絞らない）
- **flaky の台帳**: 同じ木の打ち直しで、前回落ちたテストが今回通ると、リポジトリの根の `flaky-ledger.jsonl`
  （`.gitignore` 対象、追記のみ）に1件1行の JSON `{at, tree, stage, test}` で足す。`test` は `<ファイル> > <テスト名>`。
  数えるには `jq -r .test flaky-ledger.jsonl | sort | uniq -c | sort -rn | head`。台帳に載ることは「打ち直したら通った」であって
  成功ではなく、同じテストが繰り返し載るなら直す候補
- **bail の印**: `--max-failures=3` が発火した回は、`STAGE` 行の次に `STAGE<TAB>test:e2e<TAB>bailed` の行を出す（全件は見ていない印）。
  `tw verify` の読み手は4値以外の行を読み飛ばすので、段の値は変わらない
- **ファイル単位の `pnpm run test:e2e <ファイル>` は、組み立てのあとに `pnpm run typecheck` を通す**
  （E2E の本体は実ブラウザの中で動くので、型の誤りは実行時に現れず、`tw verify` の型検査まで見つからない。
  実測 7 秒前後）。全件の印を立てて入る `check` と `test:e2e:update` は、型検査の段が別にある
  （`check`）ので省く
- **`dist/browser/` は E2E の段が自分で組み立てる**（起動は古い成果物でも止まらずに配る〔`docs/architecture/build.md`〕ので、
  組み立てを前提にすると古い画面を確かめて通ってしまう）。`playwright test` を直に流したときは `playwright.config.ts` の
  `globalSetup`（`test/built-ui-setup.ts`）が、組み立てたときの指紋が `src/browser/`・`src/shared/` の
  いまの指紋と違う（または指紋・組み立てが無い）とテストの前に落とす。黙って組み立て直さず、`pnpm run build` を打つ。**headless shell が無ければ前提不足で落ちる**
  （飛ばすと黙って守らなくなる）
- **ブラウザは Playwright の worker ごとに1つ（`browser` fixture）、ブラウザのコンテキストと tsukumo は1件ごとに1つ起こす**。
  `test/e2e/room-fixture.ts` の `test` が `run` fixture を足し、後始末は自分の pid だけに `SIGTERM` を
  送り、終わるのを待ってから一時のディレクトリを消す（広いパターンで止めない。登録した順の逆に走らせる）。
  ブラウザを1つだけ起こして共有する形（`globalSetup` で起こして `connectOptions` で繋ぐ）は採らなかった。
  全件を測ると壁時計は 73 秒・76 秒で、vitest で共有ブラウザを使っていたときの 65〜66 秒より 11〜15% 遅いだけで、
  替える閾値（2割）に収まったため（下の「E2E 全件の所要」）。**スクリーンショットは
  期待値と食い違って落ちた回（`failures/` の下）と `E2E_UPDATE=1` のときだけ撮る**。
  **落ちた test だけ、Playwright の trace を `test/e2e/output/<シナリオ>/trace.zip` に残す**
  （`openRoom` が始め、通った回は捨てる。`.gitignore` 済み）。`https://trace.playwright.dev` に
  zip を落として開くと（ブラウザの中だけで読む）、操作ごとの DOM とスクリーンショットを辿れる
- **起こし方**: fake driver・空きポート・自動オープンなし・**`TSUKUMO_HOME`・`HOME`・cwd は1件ごとの
  一時ディレクトリ**（リポジトリで起こすと Beads の実データと git の履歴が画面に入る。`HOME` には使用状況の
  送信を止めた `bd` の設定だけを置く。タスクの一覧は `bd` を起こさない（「E2E のシナリオの一覧」の `test/e2e/task-list.test.ts` の項）が、
  `bd` を起こしうるほかの機能のために残す）・
  `TZ=Asia/Tokyo`・下の固定の時計。**親の環境から `TSUKUMO_` で始まる変数は外してから渡す**。
  場面が指す手元の画像のように起こす前に cwd へ要るファイルは、`run.open` の `cwdFiles` で渡す（`open` のあとに書くと場面の手と競う）
- **`setTimeout`・`requestAnimationFrame` で束ねる・遅らせる表示を変える計画は、`## やること` のフェーズ1「前提の裏取り」に、E2E と撮影の偽の時計が rAF も止めることをどのファイルで確かめたかの1行を入れる**
  （本物のフレームで呼ぶ仕組みは `followFakeClock`。`docs/architecture/testing/e2e-artifact-and-expectation.md`「E2E の成果物と再現」の「時計の固定」）
- **名指しの場面も `opening` も、ページが繋がってから流れ始める**（起こした直後に流すと、繋がる前の
  ぶんが `hello` に畳まれてメッセージの列が揃わない）。**`open` は、`opening` と名指しの場面の予定の
  最初の静かな区切り（次の手まで 500ms 以上空く時点。予定が尽きた時点を含む）までの手が届いてから
  部屋を渡す**（予定は fake driver の `startupSteps` を足場も読む。区切りは予定の時刻だけから決まり、
  走らせる速さに依らない）。そこから先は**場面が流れ終わるのを時間で待たず**、届いたイベントを待つ。長い場面は途中のイベントで止めて撮る。**場面を速く流す設定は足さない**（ブラウザ側の
  間合いとの比が変わる）。`afterMs` は場面の始まり（`opening` は開いた時点、名指しの場面は `opening` の最後の手の続きから）からの経過で、前の手からの差ではない。手の並びの順に単調に増え（同じ値は可）、減る場面は読み込みで場面名と手の位置つきで拒まれる。**テストが答えるまで先へ進めたくない場面は、その手に `waitForAnswer: true` を付ける**（登録された答え待ちがすべて答えられるまで流さず、その手と続く手の `afterMs` は答えが届いた時点からの経過になり、単調の検査もここで数え直す。時刻で流すと答えが遅れた分だけ手が入れ替わる。足場の間合いの検査は、次の手がこの手なら無限大として扱う）。必要な瞬間が遅い場面は、短い場面を疑似セッションに足す（名前に `-quick` を付け、元の場面と同じ手を `afterMs` だけ詰める。**最終まで流して撮るテストだけがこれを使い**、途中で止めて撮る側は元の場面のまま。詰めても、`report` が差し戻される場面は最初の静かな区切りが差し戻される `report` より前に残るようにする）
- **撮るとき（`settleAndMatch` の類い）と、何も待たずに `room.page` を取り出したときは、シナリオのいる位置（渡した時点の
  最初の静かな区切りか、最後に待った手）から疑似セッションの予定の次の手までの間合いを `scene-schedule.ts` の足場が検査する**
  （`MIN_NEXT_STEP_GAP_MS` 未満なら落ちる。次の手が触る・撮るあいだに届くと、画面が替わったり messages に1件多く載ったりして食い違うため。
  `docs/architecture/testing/e2e-flake-free-writing.md` の条11）。間合いが足りない場面は、名前に
  `-hold` などを付けて最初の静かな区切りで打ち切った版を別に足す（元の場面は書き換えない）
- **起動時の切り替え先の一覧は `hello` に含まれて届くので `sessions-changed` を待たない**；`sessions-changed` を待つのは、場面が一覧を流すときと、起こし直した代が一覧を流し直すときだけ
- `maxWorkers` は所要時間ではなく check の間に手元が重くならないことを優先して決める（値は単体テストの
  `vitest.config.ts` と合わせてコア数に対する比率で決める）。所要時間が延びること自体は受け入れる

### 実測の内訳

単体の `node` project の `isolate`（あり・なし）を、全件（709 ファイル・6817 テスト、全件通過）で 3 回ずつ交互に測った。
Apple M4（10 コア）、ほかのセッションの負荷あり（1 分の平均負荷 8〜11）。
条件は `pnpm run test`（`scripts/dev/test.ts` が `vitest run` を打つ）と同じ設定で、`maxWorkers: "40%"`。`--maxWorkers` を渡す `check` 経由ではない。
`isolate` の切り替えには `vitest.config.ts` を一時的に書き換え、測定のあとに戻した。

| 回         | あり（壁時計・Vitest の Duration）           | なし（壁時計・Vitest の Duration） |
| ---------- | -------------------------------------------- | ---------------------------------- |
| 1          | 66s・65.34s                                  | 66s・65.86s                        |
| 2          | 65s・64.68s                                  | 57s・56.99s                        |
| 3          | 70s・69.39s                                  | 52s・51.29s                        |
| 中央値     | 66s・65.34s                                  | 57s・56.99s                        |
| 中央値の差 | なしは壁時計で 13.6%、Duration で 12.8% 短い |                                    |

差は 15% 未満だった。今の `isolate` の設定は `docs/coding-standards/test.md` の「単体の `dom`・`node` project はファイルごとの隔離を外して走る」の項が決める。
`tests` の累積時間は出力に無く、Duration の内訳は あり が tests 52〜54%・import 25〜27%、なし が tests 59〜60%・import 16〜17%。
あり で落ちたテストは無かった（3 回とも 709 ファイル通過）。

#### E2E 全件の所要

E2E 全件（37 ファイル・87 テスト、2 回とも全件通過）を 2 回続けて測った。
Apple M4（10 コア）。測る前に共有の git dir の `e2e-full-lock` を `mkdir` で占有し（`check --full` と同じ排他。手で作った錠は更新されず 15 分で奪われうるので、測定が 15 分を超えるなら 10 分ごとなど 15 分より短い間隔で `touch` するか、`check --full` の排他を使う）、`check-running/` が空で 1 分の平均負荷が 6 未満になるのを待ってから打ち、終わるたびに解放した。
条件は `TSUKUMO_E2E_FULL=1 pnpm run test:e2e`（`check` 経由でなく、`--max-failures` なし）で、`workers: "40%"`。壁時計は組み立て（`pnpm run build`）を含む。

| 回  | 壁時計 | Playwright の表示の所要 | 開始前の 1 分の平均負荷 | 終了直後の 1 分の平均負荷 |
| --- | ------ | ----------------------- | ----------------------- | ------------------------- |
| 1   | 73s    | 1.2m                    | 3.89                    | 8.47                      |
| 2   | 76s    | 1.2m                    | 5.13                    | 7.57                      |

最大プロセス数は取っていない（測る手段が測定自体に負荷を足すため）。
`@playwright/test` に移す前（Vitest、共有ブラウザ、35 ファイル・82 テスト）の値は、壁時計 65s・66s、開始前の 1 分の平均負荷 5.85・5.77 だった。
ブラウザの起こし方を替える閾値は、壁時計か平均負荷が 2 割を超えて悪くなること（壁時計で 79 秒）にしていた。今回は +11%・+15% で収まったので、worker ごとに起こす標準の形のままにした。
1 ファイル平均は、遅いほうの回で 76s ÷ 37 ファイル ≒ 2.05s（1 テストあたり ≒ 0.87s）。
遅いほうの回でも 5 分（300s）の約 25% で、10 分も大きく下回る。
5 分を切ったので、回数の台帳（着手1件につき 6 回）・委譲先の Bash から起こした E2E の設定を止める門・サブエージェントの Bash の印の hook を外した。`TSUKUMO_E2E_FULL` の門は残す。
