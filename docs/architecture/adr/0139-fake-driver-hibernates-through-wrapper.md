# fake driver も休止のラッパーで包み、休止の時間を試験向けの ms で縮め、固定の時計のあいだは休止しない（2026-12-17）

ステータス: 採用

**fake driver（`startFakeSession`）も、SDK の駆動と同じ休止のラッパー `createHibernatingDriver` で包む。休止をまたいで運ぶのは、本物なら transcript とプロセスの起動引数が持つもの、つまり続きの位置（opening を流したか・次に流す場面の番号・最後の `session-info` のスキルとエージェントの名前と作業ディレクトリ）と実行設定（モデル・effort・許可モード）だけで、起こすたびに引数で渡す。休止に入るか・休止中の操作の扱い・起こし直しは、ラッパーと代の目覚ましの今の作りをそのまま通す。休止までの時間は、試験向けの環境変数 `TSUKUMO_HIBERNATE_AFTER_MS`（正の整数の ms）で分の設定より先に決められるようにし、駆動の種類を問わず効かせる。固定の時計（`TSUKUMO_FIXED_CLOCK`）のあいだは休止しない。休止の確かめは単体テストと、環境変数を付けた疑似セッションでのモンキーテスト・目視で行い、疑似セッションの場面と E2E は足さない。**

この ADR は、ADR 0111 の「データの形」の契約のコメント「疑似セッションの駆動は何もしない」と、「後段の切り方」の順 2 の「疑似セッションの駆動の空の `hibernate`」を改める（ADR 0111 の本文は書き換えない）。ADR 0111 のほかの決定（止めない 5 つ・休止中の操作の表・`resume` での再開・占有の印・既定の 30 分）は変えない。
実装は後続のタスクが行う。この ADR に書く識別子は予定で、名前は実装で用語集に合わせてよい。

## 何が困っていたか

- fake driver の `hibernate` は空で、休止のラッパーは SDK の駆動にしか掛からない。代の目覚ましは駆動の種類を見ないので、疑似セッションの部屋でも 30 分で鳴り、空の `hibernate` に落ちて何も起きない
- このため、休止中に依頼を送る・答える・モデルを変える、答え待ちやバックグラウンドタスクのあいだは休止しない、休止の直前・直後の再読み込み、ピン留めとの組み合わせを、疑似セッションでも E2E でも確かめられない。2026-12-16 のモンキーテスト（観点 settings-hibernate）が、休止の画面の確かめで行き止まった
- 休止までの時間は分の整数（`TSUKUMO_HIBERNATE_AFTER_MINUTES`）で、最短でも 1 分待つ。疑似セッションや試験では待てない
- 固定の時計のあいだに休止の目覚ましが鳴るかは、決めていなかった（下の「計測」で鳴らないと分かった）

## 前提の裏取り

2026-12-17 の主ブランチ（85027a635）で確かめた。

| 前提                                         | 確かめた場所                                                                                                                                                               | 結果                                                                                                                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| fake driver の休止は空                       | `src/server/session-driver/adapter/fake/fake-driver.ts` の `startFakeSession`                                                                                              | 返す駆動の `hibernate` は何もしない関数                                                                                                                                            |
| ラッパーは SDK の駆動にだけ掛かる            | `src/wiring/session-launch.ts` の `startDriver`・`startRealDriver`                                                                                                         | `fake` は `startFakeSession` をそのまま返し、`createHibernatingDriver` を呼ぶのは `startRealDriver` の中だけ                                                                       |
| 代の目覚ましは駆動の種類を見ない             | `src/server/session/core/session-generation-start.ts`                                                                                                                      | `hibernateAfterMs` があれば `createHibernationAlarm` を作り、鳴ったら `holdsAwake` と `carryOf` を読み直して `live?.hibernate(carry)` を呼ぶ                                       |
| 休止までの時間の設定                         | `src/server/core/config.ts` の `readConfig`・`readHibernateAfterMinutes`                                                                                                   | `"0"` なら 0、正の整数ならその値、読めなければ既定の 30。0 なら `hibernateAfterMs` を置かず、それ以外は分 × 60_000。駆動の種類も固定の時計も見ない                                 |
| 固定の時計は進まない                         | `src/server/adapter/local-time.ts` の `createServerClock`                                                                                                                  | 固定の値があれば、その瞬間のエポックミリ秒を返し続ける関数を返す                                                                                                                   |
| E2E は必ず固定の時計で走る                   | `test/e2e/tsukumo-process.ts`                                                                                                                                              | `TSUKUMO_FIXED_CLOCK` を渡して起こす。`scripts/` の撮影とモンキーテストの道具は渡さない（`scripts/` に `TSUKUMO_FIXED_CLOCK` の出現は 0 件）                                       |
| 固定の時計では「時間が経たない」が既存の意味 | `src/server/session/core/event/waiting-line-alarm.ts`、`src/shared/session/shown-reaction.ts`                                                                              | 待ちの一言の目覚ましも、発火したら時計を読み直して届いていなければ掛け直す。畳む側も `values.now >= dueAt` で時計を見る。固定の時計では待ちの一言が出ない                          |
| 休止中の操作の扱いはラッパー1か所にある      | `src/server/session-driver/core/hibernation.ts` の `createHibernatingDriver`                                                                                               | 依頼は `sendPrompt` で起こし、切り替えは `changeSetting` で実行設定を書き換えて確認のイベントを流し、読み取り・答え・中断は `whenAwake` で起こさない                               |
| 中の駆動の形                                 | `src/server/session-driver/core/session-driver.ts` の `AwakeDriver`                                                                                                        | `SessionDriver` から `hibernate` を除いた形。ラッパーの `launch` はこの形を返す                                                                                                    |
| 起きている切り替えの確認は既に本物とずれる   | `src/server/session-driver/adapter/sdk/sdk-driver.ts` と fake driver の `setModel`                                                                                         | 本物は `model-changed` を流し、fake driver は `session-info` を流す                                                                                                                |
| 止めない場合と休止中の操作の単体テスト       | `test/server/session/core/hibernation-hold.test.ts`・`test/server/session-driver/core/hibernation.test.ts`・`test/server/session/core/session-manager-hibernation.test.ts` | 答え待ち・「一度だけ許可」・バックグラウンドタスク・予約のあいだ休止しないこと、休止中の切り替え・読み取り・答え・中断、閉じた駆動のイベントの切り捨て、代の目覚ましを確かめている |

## 計測: 固定の時計で休止の目覚ましが鳴るか

`createHibernationAlarm` に、凍った `now`（固定の時計と同じ関数）と進む `now` を渡し、`afterMs` を 50 にして `observe(false)` のあと 400ms 待って数えた。スクリプトは使い捨てで、リポジトリに残していない。出力:

```
fixed clock (TSUKUMO_FIXED_CLOCK): afterMs=50 waited=402ms rings=0 nowCalls=16
real clock: afterMs=50 waited=403ms rings=1 nowCalls=3
```

- 固定の時計では `afterMs` を過ぎても鳴らない。発火のたびに `now() < dueAt` に当たり、同じ `dueAt` で `afterMs` の間隔のタイマーを掛け直し続ける（`now` の 16 回は、数え始めと最初の待ちの長さの2回と、7 回の発火ごとの2回）
- 今の既定の 30 分では無害。ms の短い値を渡すと、短い間隔のタイマーが止まらずに回る

## 決めたこと

### 論点 1: fake driver の休止の作り — 本物と同じラッパーで包み、続きの位置を渡す

**採る: `startDriver` は fake driver も SDK の駆動も同じ `createHibernatingDriver` で包む。fake driver はラッパーへ渡す起こし方（`fakeLauncher`）を持ち、起こすたびに、直前に起こした fake driver の続きの位置と、ラッパーが決めた実行設定を渡す。**

```ts
// src/server/session-driver/adapter/fake/fake-driver.ts
// 休止で閉じた fake driver が残す続きの位置。本物の transcript の代わり
type FakeResumePoint =
  | { readonly kind: "unopened" } // opening をまだ流し始めていない
  | {
      readonly kind: "opened" // opening を流したあと
      readonly playedTurns: number // 次の依頼で流す場面の番号
      readonly carried: CarriedSessionInfo // 最後の session-info のスキル・エージェントの名前と作業ディレクトリ
    }

type FakeDriverOptions = {
  readonly session: FakeSession
  readonly scene?: string
  readonly sceneUntil?: number
  readonly firstViewer: Promise<void>
  readonly expressions: readonly Expression[]
  readonly onEvent: (event: SessionEvent) => void
  readonly settings: LaunchSettings // 起こすときのモデル・effort・許可モード
  readonly resumeFrom: FakeResumePoint
}

type FakeDriver = AwakeDriver & { readonly resumePoint: () => FakeResumePoint }

function startFakeSession(options: FakeDriverOptions): FakeDriver

// 休止のラッパーへ渡す起こし方。起こすたびに、直前の fake driver の resumePoint() を渡す
function fakeLauncher(
  options: Omit<FakeDriverOptions, "settings" | "resumeFrom" | "onEvent">,
): (start: SessionStart, settings: LaunchSettings, onEvent: (event: SessionEvent) => void) => AwakeDriver

// src/wiring/session-launch.ts の startDriver: 2つの駆動を同じラッパーで包む
createHibernatingDriver({
  launch: driver.kind === "fake" ? fakeLauncher({ ... }) : /* 今の startSdkDriver の起こし方 */,
  start: seed.start,
  settings: { model, effort, permissionMode }, // seed.sessionDefault から
  onEvent,
  now: context.now,
  diagnose: options.appendDiagnostic,
})
```

| `startFakeSession` が閉じ込めた状態                       | 休止をまたいで | 運ぶ口                                                               | 本物で同じ役を持つもの                                  |
| --------------------------------------------------------- | -------------- | -------------------------------------------------------------------- | ------------------------------------------------------- |
| モデル・許可モード・effort                                | 要る           | 起動の引数 `settings`（ラッパーが carry と休止中の切り替えから作る） | `HibernationCarry` の3欄と、`startSdkDriver` の起動引数 |
| 次の依頼で流す場面の番号（`playedTurns`）                 | 要る           | `FakeResumePoint` の `playedTurns`                                   | transcript                                              |
| opening を流し始めたか                                    | 要る           | `FakeResumePoint` の `kind`                                          | transcript（無ければ新規）                              |
| スキル・エージェントの名前と作業ディレクトリ（`carried`） | 要る           | `FakeResumePoint` の `carried`                                       | `resume` で起こしたときの `init`                        |
| 答え待ち・自動判定の拒否・答えを待つ手の続き              | 要らない       | —                                                                    | `holdsAwake` が、これらが残るあいだは休止させない       |
| 予定の手のタイマー                                        | 捨てる         | `close` が消す                                                       | 子プロセスと一緒に失われる                              |
| 差し戻しの預かり（`callReview`）                          | 要らない       | 起こすたびに作る                                                     | 本物の駆動も起こすたびに作る                            |
| 終わった・閉じたの印                                      | 要らない       | —                                                                    | 終わった駆動はラッパーが休止しない                      |

- `opened` から起こした fake driver は、opening も名指しの場面も流さない。起こした直後に今と同じプラン・`model-effort-support`・`effort-changed` を流し、続けて `carried` を載せた `session-info` を1回流す（本物の `resume` の `init` に当たる。モデルと許可モードは `settings` の値）。次の依頼は `playedTurns` 番目の場面から流す
- `unopened` から起こした fake driver は今と同じで、最初のビューを待って opening と名指しの場面を流す。最初のビューの前に休止して依頼で起きた部屋では、最初のビューの約束が既に解けているので、opening は依頼の記録のあとに流れ始める（本物も `init` は依頼のあとに届く）
- `fakeLauncher` は、直前の fake driver を閉じたあとに `resumePoint()` で読むだけで、引数の入れ物を書き換えない。ラッパーは前の駆動を `close` してから次を起こすので、読む時点で前の fake driver の状態は止まっている
- 起こし方の `start` は fake driver では読まない。続きの位置が transcript の代わりになる
- 最初の effort は、`FAKE_DEFAULT_EFFORT` をやめて代の種の `sessionDefault`（覚えた既定）から取る。本物の駆動と同じ取り方になる。`FakeDriverOptions` の `sessionDefault` の欄は `settings` に置き換わる
- 休止の目覚まし（`createHibernationAlarm`）・`holdsAwake`・`carryOf`・`createHibernatingDriver` は変えない
- `FakeResumePoint` は、疑似セッションの場面の欄 `resume`（続きのセッションとして過去の transcript を指す欄。`fake-session-resume.ts` が読む）とは別のもの

### 論点 2: 休止のきっかけ — 試験向けの ms の環境変数

**採る: 環境変数 `TSUKUMO_HIBERNATE_AFTER_MS`（`ENV_NAMES` に `audience: "test"` で足す）を足す。正の整数の ms で、あれば `TSUKUMO_HIBERNATE_AFTER_MINUTES` より先に効く。駆動の種類を問わない。**

`readConfig` の `hibernateAfterMs` は、上から先に当たったもので決める。

1. 固定の時計（`fixedClock`）がある → 置かない（論点 3）
2. `TSUKUMO_HIBERNATE_AFTER_MS` が正の整数 → その ms
3. `TSUKUMO_HIBERNATE_AFTER_MINUTES` が `0` → 置かない。それ以外 → 分 × 60_000（今のまま）

- 本物の部屋を数秒で休止させる確かめにも同じ変数を使える
- `TSUKUMO_HIBERNATE_AFTER_MINUTES` は利用者向けの設定のまま、分の整数の契約を変えない

### 論点 3: 固定の時計での休止 — 固定の時計のあいだは休止しない

**採る: `readConfig` は、固定の時計があれば `hibernateAfterMs` を置かない。代の目覚ましを作らないので、固定の時計のあいだは休止しない。`TSUKUMO_HIBERNATE_AFTER_MS` と一緒に渡しても休止しない。**

- 固定の時計は、待ちの一言が出ないのと同じく「時間が経たない」が既存の意味。休止もこれにそろえる
- E2E は固定の時計で走るので、休止で揺れない
- 今の作り（鳴らずに掛け直し続ける。上の「計測」）を暗黙のまま残すと、ms の短い値で回り続けるタイマーになる。設定の1か所で切れば、目覚ましの作りは変えずに済む

### 論点 4: 休止の場面の割り振り — 単体テストと、環境変数つきの疑似セッション

**採る: 疑似セッションの場面は足さず、E2E も置かない。新しく足す確かめは単体テストに置き、利用者の操作との組み合わせは `TSUKUMO_HIBERNATE_AFTER_MS` を付けた疑似セッションのモンキーテストと目視で回す。**

| 確かめること                                                                                                                             | 置き場                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `opened` から起こすと opening を流さず次の場面から続き、`carried` つきの `session-info` と渡した実行設定で流す                           | 単体テスト（fake driver）                          |
| `unopened` から起こすと今と同じく最初のビューを待って opening を流す                                                                     | 単体テスト（fake driver）                          |
| `createHibernatingDriver` と `fakeLauncher` を組み、休止 → 依頼で次の場面が流れる。休止中の `setModel` が起こし直した fake driver に渡る | 単体テスト（fake driver とラッパーの組み合わせ）   |
| `TSUKUMO_HIBERNATE_AFTER_MS` が分の設定より先に効く。固定の時計があれば `hibernateAfterMs` が無い                                        | 単体テスト（`test/server/core/config.test.ts`）    |
| 答え待ち・バックグラウンドタスク・予約のあいだは休止しない。休止中の切り替え・読み取り・答え・中断                                       | 今の単体テストのまま（前提の裏取りの最後の行）     |
| 休止中の目盛りと詳しい面（最後に読めた値か `hibernating`）                                                                               | `capture-view.ts --stub-rpc` で撮る（今の道具）    |
| 休止中に依頼を送る・答える・モデルを変える、休止の直前・直後の再読み込み、ピン留めとの組み合わせ                                         | 環境変数つきの疑似セッションでモンキーテストと目視 |

- 疑似セッションの場面を足さないのは、休止が時間で入る状態で、場面の手では作れないため。答え待ち・バックグラウンドタスクと組むときは、今の場面（`question-multi`・`background-task` など）に環境変数を添える
- E2E を置かないのは、休止が画面に何も足さず（ADR 0111 の利用者の決定の 4）、ブラウザが受けるフレームが起きている部屋への依頼と同じで、実ブラウザでしか確かめられないものが無いため。E2E は固定の時計で走るので、論点 3 で休止しない
- 手順は `docs/architecture/testing/visual-check-interaction.md` に、環境変数は `docs/readme/configuration.md` の表に載せない変数の一覧に書く

### 論点 5: ADR 0111 を覆す範囲

**採る: 覆すのは、ADR 0111 の「データの形」の契約のコメント「疑似セッションの駆動は何もしない」と、「後段の切り方」の順 2 の「疑似セッションの駆動の空の `hibernate`」の2か所だけ。ADR 0111 のステータスを「一部置き換え（→ 0139）」にし、`覆された決定:` の注と、2か所の近くに引用の1行を置く。**

- ADR 0111 のほかの決定（止めない 5 つ・休止中の操作の表・`resume` での再開・占有の印・既定の 30 分・休止は `session-driver/core` のラッパー1つに閉じる）は変えない。論点 1 はラッパー1つに閉じる決定を fake driver に広げる
- 環境変数 `TSUKUMO_HIBERNATE_AFTER_MS` と固定の時計の扱いは、ADR 0111 が決めていなかったことなので、覆すのではなくこの ADR に足す

## 採らなかった案

| 案                                                                                                                                              | 物差し                                                                                                                                                                                                                                                                                                                         | 判定     |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| 論点 1 案B: fake driver の中に休止の相（起きている・休止中と、休止中の実行設定）を持たせ、`hibernate(carry)` で予定の手を消して設定を書き換える | 触るファイルは fake driver と設定だけで少ない。だが休止中の操作の表（ADR 0111 論点 2）を fake driver に写すことになり、休止の決まりを変えるたびに2か所を直す。起きている `setModel` の写しは既に本物とずれている。ラッパーの世代の切り捨て・内訳の預かり・足跡を疑似セッションで通せず、モンキーテストで本物の不具合を拾えない | 採らない |
| 論点 1 案A': 続きの位置を可変の入れ物にし、起こすたびに同じ入れ物を渡して fake driver が書き換える                                              | 呼び出し先が引数の入れ物を書き換える契約になる（`.claude/rules/typescript.md` の「引数の入れ物が呼び出し先で書き変わる契約にしない」）。閉じた fake driver から読む形で同じことができる                                                                                                                                        | 採らない |
| 論点 2: 場面の手に休止の印を置く                                                                                                                | fake driver は自分を包むラッパーを休止させられない。代の目覚ましまで届けるには試験だけの `SessionEvent` の種類が要る。`holdsAwake` を通らずに休止させると、答え待ちのあいだは休止しないことを確かめられない                                                                                                                    | 採らない |
| 論点 2: `TSUKUMO_HIBERNATE_AFTER_MINUTES` に小数を許す                                                                                          | 利用者向けの設定の契約を試験の都合で変える                                                                                                                                                                                                                                                                                     | 採らない |
| 論点 2: 手続き（RPC）かシグナルで今すぐ鳴らす                                                                                                   | 代の目覚ましへ試験だけの継ぎ目を通す。論点 3・4 で E2E に要らなくなり、モンキーテストと目視は短い ms で足りる                                                                                                                                                                                                                  | 採らない |
| 論点 3: 目覚ましだけ別の単調な時計で測って鳴らす                                                                                                | サーバの時計（`createServerClock`。lint の `tsukumo/server-temporal-now` が「いま」を読む場所を縛る）と別の時計の口が増え、配線から代の目覚ましまで渡す引数が要る。E2E は実時間で休止するが、休止は WebSocket に何も流さないので条件で待てない                                                                                 | 採らない |
| 論点 3: 今のまま（固定の時計では暗黙に鳴らない）                                                                                                | ms の短い値と組むと、鳴らずに掛け直すタイマーが回り続ける。鳴らない理由が目覚ましの作りの中に隠れる                                                                                                                                                                                                                            | 採らない |
| 論点 4: 休止の場面を疑似セッションに足す                                                                                                        | 休止は時間で入る状態で、場面の手では作れない（論点 2 の場面の手の印と同じ）。場面を足しても、中身は環境変数を添えた今の場面と同じになる                                                                                                                                                                                        | 採らない |
| 論点 4: 休止の流れを E2E に1本置く                                                                                                              | 休止は画面に何も足さず、実ブラウザでしか確かめられないものが無い。E2E は固定の時計で走るので、論点 3 と食い違う                                                                                                                                                                                                                | 採らない |

## この ADR が改めるもの

| ADR・文書・コード                                                                                                    | 扱い               | 改めたあとの形                                                                                            |
| -------------------------------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------- |
| ADR 0111「データの形」の契約のコメント「疑似セッションの駆動は何もしない」                                           | ステータスと注のみ | `一部置き換え（→ 0139）`。fake driver も休止のラッパーで包む（論点 1）                                    |
| ADR 0111「後段の切り方」の順 2 の「疑似セッションの駆動の空の `hibernate`」                                          | ステータスと注のみ | 同上                                                                                                      |
| `src/server/session-driver/core/session-driver.ts` の頭のコメントと `hibernate` のコメント                           | 実装のタスクが直す | 2つの駆動を同じラッパーで包むこと。「疑似セッションの駆動は何もしない」を消す                             |
| `src/server/session-driver/adapter/fake/fake-driver.ts`・`src/wiring/session-launch.ts`・`src/server/core/config.ts` | 実装のタスクが直す | 論点 1〜3                                                                                                 |
| `docs/glossary/communication.md` の「fake driver」                                                                   | 実装のタスクが直す | 英語識別子に `FakeResumePoint`・`fakeLauncher` を足す（コードより先に）                                   |
| `docs/readme/configuration.md` の表に載せない変数の一覧                                                              | 実装のタスクが直す | `TSUKUMO_HIBERNATE_AFTER_MS` を足し、`TSUKUMO_FIXED_CLOCK` の行に固定の時計のあいだは休止しないことを足す |
| `docs/architecture/testing/visual-check-interaction.md`                                                              | 実装のタスクが直す | 環境変数つきの疑似セッションで休止を確かめる手順                                                          |

## 残る害

- 疑似セッションの部屋も、固定の時計が無ければ既定の 30 分で休止する（今は目覚ましが空の `hibernate` に落ちている）。画面には何も足さないので、見える違いは休止中の目盛りの読み直しだけ。最初のビューの前に休止した部屋は、そのあとタブを開いても依頼を送るまで opening が流れない（最初のビューを待つのは fake driver だけで、本物の駆動には無い振る舞い）
- `TSUKUMO_HIBERNATE_AFTER_MS` を短くすると、場面の中でターンの終わりのあとに残った予定の手（止めない場合に当たらないもの）が、休止で捨てられることがある。確かめるときは、場面の最後の手より長い値を渡す
- 休止中の内訳とプラン使用量は、ラッパーが最後に読めた値を返す。fake driver の固定値ではなく、本物と同じ見え方になる

## 見直す条件

- **休止が画面に何かを足すようになる**（ADR 0111 の利用者の決定の 4 が改まる）。実ブラウザで確かめるものができるので、E2E と固定の時計の扱い（論点 3・4）を決め直す
- **休止をまたいで、続きの位置と実行設定のほかに運ぶものが要る**（たとえば答え待ちのあいだも休止するように止めない場合が改まる）。`FakeResumePoint` の欄を決め直す
- **E2E が固定の時計を使わなくなる**。論点 3 の「E2E は休止で揺れない」の根拠が変わる
