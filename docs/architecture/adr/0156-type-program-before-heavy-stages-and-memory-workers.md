# 検証の型の組を単体・E2E の前に走らせ、単体・E2E の worker の数を重い段を起こす直前の空きメモリで決める（2026-12-20）

ステータス: 一部置き換え（→ 0158）

覆された決定:

- 0158: 単体の worker の数を空きメモリと単体の量 1.9GB で決め、単体と E2E に同じ数を配る（論点 4: 式）

**`pnpm run check` は、検証の錠 `verification-lock` を1回占有したまま、型のプログラムを読む組（typecheck→lint）を先に走らせ、組の結果が全部確定してから重い段（単体・E2E）を同時に起こす。重い段を起こす直前に1回だけ `sysctl -n kern.memorystatus_level` を読み、空きの割合から総メモリの 33% を引いた量を、走る重い段の worker 1つあたりの量（単体 1.9GB・E2E 0.4GB）の和で割った数を、単体と E2E に同じだけ配る。数は 1 以上で、今の CPU からの数（10 コアで 4）を超えない。`TSUKUMO_CHECK_WORKER_BUDGET` があれば空きを使わず今の分け方にし、空きを読めなければ今の CPU からの数にする。**

この ADR は ADR 0146 の「2. `check`」の「錠の中の段は今と同じく同時に走り」と、「4. worker の予算」の「単体と E2E にそれぞれ `floor(予算 / 2)`（最小 1）を渡す」「予算の算出式（`2 × max(1, round(コア数 × 0.40))`）と `TSUKUMO_CHECK_WORKER_BUDGET` は今のまま」を一部置き換える。
錠・待ちの上限・nice 10・軽い段の扱い・落ちたときの止め方は変えない。`step-check` と `e2e-update` も変えない。

## 何が困っていたか

ADR 0146 で重い段を作業ツリーをまたいで1本ずつにし、nice 10 に下げたあとも、検証の実行中に PC 全体が重くなった。
ADR 0146 の「見直す条件」の「1本だけでもスワップが増え続けるなら、予算をメモリから決める案を計測して決める」に当たる。

## 利用者が決めたこと（2026-12-20）

- 対策の3案（メモリのピークを下げる・単体の全件を軽くする・送る前の E2E を絞る）から、1案目の「型の組（typecheck→lint）を単体・E2E と重ねず、単体・E2E の worker の数を空きメモリで決める」を採る
- 空きメモリの読み取りに、読み取り専用の `sysctl -n <キー>` をコードから起こしてよい。ほかの外部コマンド（`vm_stat`・`memory_pressure` など）をコードから起こすのは範囲外
- `TSUKUMO_CHECK_WORKER_BUDGET` による上書きは残す。ADR 0146 の錠と nice 10 は変えない

## 計測

2026-12-20 12:25〜12:29 に、tsukumo-4 の `pnpm run check --full` を1本（252 秒。7段とも通過、錠の待ちなし）、開始の1分前から終了の1分後まで3秒ごとに測った（125 回）。
機は Apple M4（10 コア）・16GB。プロセスは物理フットプリント（`top` の MEM 列）で数え、`check` の子孫を段に振り分けた。
記録の取り方と集計は作業ツリーの外の Node のスクリプト2つで、記録はリポジトリに置かない。GB・MB は 1024 の累乗で数える。

### 空きメモリとスワップ

| 値                                       | 開始前（平均） | check の間の最小 | 終了後 |
| ---------------------------------------- | -------------- | ---------------- | ------ |
| `vm_stat` の free                        | 0.27GB         | 0.01GB（228 秒） | 3.05GB |
| `vm_stat` の inactive                    | 4.79GB         | 1.60GB（228 秒） | 3.78GB |
| `os.freemem()`                           | 0.27GB         | 0.04GB（225 秒） | 3.38GB |
| `sysctl` の free＋speculative＋purgeable | 0.98GB         | 0.04GB（228 秒） | 4.01GB |
| 上の値＋pageable_external                | 4.34GB         | 1.22GB（228 秒） | 6.43GB |
| `kern.memorystatus_level`                | 63.7%          | 20%（228 秒）    | 73%    |

- スワップの使用量: 開始前 2.70GB → 最大 7.47GB（228 秒）→ 終了後 3.99GB。圧縮に占めるメモリは 2.63GB → 最大 8.70GB → 1.12GB
- スワップが増えたのは2回。36→39 秒の +0.50GB と、216→228 秒の +4.43GB

### 段ごとの物理フットプリント

| 段                                             | 見えた区間（起動からの秒） | 合計のピーク     | 1プロセスのピーク |
| ---------------------------------------------- | -------------------------- | ---------------- | ----------------- |
| typecheck（`tsc`）                             | 3〜15                      | 1.13GB           | 1.11GB            |
| lint（`tsgolint`・`oxlint`・depcruise）        | 21〜42                     | 3.70GB（36 秒）  | 3.14GB            |
| 単体（vitest の本体と worker）                 | 3〜249                     | 9.04GB（225 秒） | 2.70GB            |
| E2E（Playwright・Chromium・`node src/cli.ts`） | 3〜183                     | 2.80GB（72 秒）  | 0.27GB            |

- 所要: `check` 252 秒、単体 250 秒（vitest の Duration）、E2E 3.1 分（Playwright）。型の組は起動から 3〜42 秒
- 単体は 192 秒まで worker がファイルごとに入れ替わり、1つ 0.1〜0.5GB だった。195〜228 秒は同じ pid の worker 4つが 30 秒生き、1つ 1.9〜2.8GB に育った（本体 1.1GB と合わせて 9.04GB）。出力の最後のファイルは `|node|`（`isolate: false`）なので、終盤の worker はこの project と推定する
- E2E の worker 1つあたりは約 0.7GB（Playwright の worker 0.27GB・Chromium 約 0.25GB・`node src/cli.ts` 0.16GB）

### 型の組と単体・E2E の重なり

- typecheck は 3〜15 秒、lint は 21〜42 秒に単体・E2E と重なった。36 秒に `check` の子孫の合計が 7.38GB（型の組 3.70GB・単体 1.41GB・E2E 2.22GB）になり、`kern.memorystatus_level` が 33 に落ち、39 秒にスワップが 0.50GB 増えた
- 単体の終盤（195〜228 秒）は型の組も E2E も終わっていて、単体だけで 9.04GB になり、スワップが 4.43GB 増えた

### 候補の値の推移（抜粋）

| 起動からの秒 | check の子孫の合計 | `vm_stat` free | free＋spec＋purg | ＋external | level | `os.freemem()` | スワップ |
| ------------ | ------------------ | -------------- | ---------------- | ---------- | ----- | -------------- | -------- |
| -60          | 0MB                | 86MB           | 278MB            | 3735MB     | 61    | 92MB           | 2764MB   |
| 0            | 12MB               | 282MB          | 1165MB           | 4582MB     | 64    | 185MB          | 2764MB   |
| 24           | 5570MB             | 69MB           | 90MB             | 2331MB     | 40    | 731MB          | 2764MB   |
| 36           | 7560MB             | 84MB           | 132MB            | 2006MB     | 33    | 64MB           | 2764MB   |
| 39           | 2608MB             | 219MB          | 218MB            | 2006MB     | 31    | 3024MB         | 3277MB   |
| 42           | 3982MB             | 889MB          | 978MB            | 2854MB     | 50    | 1199MB         | 3245MB   |
| 72           | 4104MB             | 95MB           | 147MB            | 1989MB     | 56    | 467MB          | 3181MB   |
| 102          | 3936MB             | 69MB           | 144MB            | 2081MB     | 48    | 1395MB         | 3165MB   |
| 180          | 1991MB             | 422MB          | 707MB            | 2939MB     | 41    | 304MB          | 3133MB   |
| 195          | 1498MB             | 1527MB         | 1633MB           | 4426MB     | 61    | 1571MB         | 3117MB   |
| 216          | 4410MB             | 87MB           | 50MB             | 2577MB     | 43    | 442MB          | 3117MB   |
| 219          | 7386MB             | 43MB           | 47MB             | 1856MB     | 32    | 112MB          | 3973MB   |
| 222          | 8368MB             | 20MB           | 47MB             | 1638MB     | 33    | 58MB           | 5344MB   |
| 228          | 5660MB             | 14MB           | 44MB             | 1247MB     | 20    | 3721MB         | 7649MB   |
| 234          | 690MB              | 6542MB         | 6675MB           | 7974MB     | 67    | 6505MB         | 4605MB   |

- free・`os.freemem()`・free＋speculative＋purgeable は、平常時（-60〜0 秒）も 0.1〜1.2GB で、スワップが増えた時と見分けられない。`os.freemem()` はほかの値より少しあとに読んだので、メモリが返る瞬間（39 秒・228 秒）にずれる
- ＋pageable_external は平常時 3.7〜4.6GB、スワップが増えた時 1.6〜2.0GB。ただし 72 秒（1.99GB）・102 秒（2.08GB）はスワップが増えなかった
- `kern.memorystatus_level` は平常時 61〜65。スワップが増え始めた標本の level は 31・32 で（直前の標本は 33・43）、増え始めたあとは 34 まで戻っても増え続けた。39〜41 まで落ちた 24〜33 秒・177〜180 秒は増えなかった

### check の外

- ほかの作業ツリーの検証は錠を待たなかった（「ほかの検証が終わるのを待っている」の行なし）
- `check` の子孫でない vitest らしいプロセスの組（親の node・pnpm と worker 4つ前後。錠を取らない直打ちと推定）が、165〜189 秒・195〜213 秒・終了後の 270〜282 秒に走り、合計のピークは 1.4GB だった。177〜180 秒の level の落ち込み（43・41）はこれと重なる
- `check` の外のプロセスの物理フットプリントの合計は 15.6〜17.6GB（圧縮・スワップした分を含む）

## 決めたこと

### 論点 1: 型の組が落ちたとき — 単体・E2E を起こさずに終える

- 型の組か軽い段が落ちたら、今の `pickStagesToStop` が `running` の重い段を止める。`running` はまだ起きていない重い段も含むので、重い段は子を起こさずに `stopped` で返る（`runBuffered` が `isStopRequested` を見る）
- STAGE の行は `unobserved` で、最後の行の「止めたフェーズ」に出る。`.check-record.json` には書かず（`nextRecord` が止めた段を外す）、次の回の `planRerun` は単体・E2E を流す。新しい分岐は足さない
- 今も lint が落ちると、走っている単体・E2E を `SIGTERM` で止めて同じ判定になる。変わるのは、止めるまでに単体・E2E が使っていた CPU とメモリ（計測では lint が走っていた 36 秒に単体・E2E で 3.63GB）を使わなくなること

### 論点 2: 読む値 — `kern.memorystatus_level`

- `sysctl -n kern.memorystatus_level`（カーネルが保つ空きの割合。0〜100 の整数）を読む。スワップが増え始めた標本の level は 31・32 で、39〜41 まで落ちただけの区間では増えなかった。1つのキーで読める
- 採らない: `os.freemem()` と `sysctl` の free＋speculative＋purgeable（平常時も 0.1〜1.2GB で、スワップの前後を見分けられない）。＋pageable_external（2GB 前後でスワップが増える時と増えない時がある）。inactive のページ数は `sysctl` で読めず、`vm_stat` をコードから起こすのは承認の範囲外
- macOS 以外と、`sysctl` が失敗したとき・出力が 0〜100 の整数でないときは「読めない」とし、今の CPU からの数にする。CI（`.github/workflows/ci.yml`）は `pnpm run check` を打たない

### 論点 3: 読む時点 — 錠の中で、型の組が終わったあと、重い段を起こす直前に1回

- 型の組が走っている間に読むと、lint の分だけ低く出る。計測では lint が終わった 39→42 秒に level が 31 から 50 に戻った
- 錠を取る前に読むと、ほかの作業ツリーの重い段が走っている値を読むことがある
- 単体と E2E は同じ1回の読みから配る

### 論点 4: 式 — 総メモリの 33% を残し、worker 1つあたりの量の和で割る

`worker の数 = min(CPU からの数, max(1, floor((level − 33) / 100 × 総メモリ / 走る重い段の worker 1つあたりの量の和)))`

- worker 1つあたりの量は、空き（level × 総メモリ）とスワップの和を何 GB 減らすかで数える
  - 単体 1.9GB: 終盤の worker 4つで、195 秒から 225 秒までに level が 61 から 34 へ 27 ポイント（4.32GB）落ち、スワップが 3.37GB 増えた。合わせて 7.69GB を 4 で割る
  - E2E 0.4GB: 物理フットプリントの 0.7GB に、計測全体で `check` の子孫の合計と空きを比べた傾き（物理フットプリント 1GB で空きが 0.6GB 減る）を掛ける。macOS はほかのアプリの使っていないページを先に圧縮するので、空きは物理フットプリントほどは減らない
- 残す量は総メモリの 33%。スワップが増え始める手前の level（増え始めた標本は 31・32、その直前の標本は 33・43）に合わせる。余裕は、単体の終盤と E2E のピークが同時に来るとみなす和の側で持つ（計測では E2E は単体の終盤の 12 秒前に終わった）
- 単体と E2E には同じ数を配る。走る重い段が1つだけなら、その段の量だけで割る。単体が所要の長い側（4 worker で 250 秒、E2E は 186 秒）なので、E2E に余りを回しても全体の所要は縮まない
- 下限は 1。上限は今の CPU からの数（`floor(2 × max(1, round(コア数 × 0.40)) / 2)`。10 コアで 4）
- `TSUKUMO_CHECK_WORKER_BUDGET` が正の整数なら、空きを使わず `floor(上書き / 2)`（最小 1）を配る（今と同じ）
- 決めた数と、決めた元（空きの割合・上書き・読めない）を1行で出す
- 16GB の機で両方が走るとき、level 61 以下で 1+1、62〜76 で 2+2、77〜90 で 3+3、91 以上で 4+4。単体だけなら 57 以上で 2、69 以上で 3、81 以上で 4。E2E だけなら 43 以上で 4。計測の平常時（61〜65）はおおむね 2+2 で、1+1 との境目に近い
- 2+2 の終盤の見込み（推定）: 単体の worker 2つで空きとスワップの和が約 3.8GB 減り、level は 62 前後から 38 前後まで下がる。E2E のピークが重なると 33 前後まで下がる

### 論点 5: 所要の延び — 時間の上限は置かず、空きで決めた数で延びるのを受け入れる

- 型の組が重い段の前に入る分は約 40 秒（計測の型の組は起動から 3〜42 秒）
- worker が 4 から 2 になると、単体と E2E はそれぞれ最大でおよそ 2 倍になる（推定。CPU の取り合いとスワップが減る分だけ縮む）。`check --full` は 252 秒から 7〜9 分の見込み（推定）。1+1 のときは単体が最大でおよそ 4 倍になる
- 所要のための下限（2 以上）は置かない。スワップが増えると検証の外の操作まで遅くなる
- 錠の待ちの上限（`DEFAULT_EXCLUSION_OPTIONS` の `waitLimitMs`、30 分）は変えない。9 分の `check --full` が 3 本並んでも収まる。上限を超えて落ちる回は ADR 0146 の「見直す条件」で見る

## 実装の形（書き換えは後段が行う）

```ts
// scripts/dev/lib/check-stage.ts（純粋）
export type LockedStages = {
  /** 型のプログラムを読む段。この順に1つずつ走らせる。 */
  readonly typeProgram: readonly Stage[]
  /** 重い段。型の組が全部決まってから同時に起こし、worker を分け合う。 */
  readonly heavy: readonly Stage[]
}
export function groupStagesByLock(stages: readonly Stage[]): {
  readonly locked: LockedStages
  readonly free: readonly (readonly Stage[])[]
}

// scripts/dev/lib/verification-lock.ts（段の中身を知らない）
/** 波の中の組は同時に、組の中の段は1つずつ起こす。 */
export type ExclusiveWave<T> = readonly (readonly ExclusiveStep<T>[])[]
/** 1回の占有の中で、前の波の段が全部決まってから次の波を起こす。全部の段が決まったら解放する。 */
export function runWavesExclusively<T>(
  directory: string,
  options: ExclusionOptions,
  waves: readonly ExclusiveWave<T>[],
): readonly (readonly (readonly Promise<T>[])[])[]

// scripts/dev/lib/worker-budget.ts（純粋）
export type MemoryReading =
  | { readonly kind: "read"; readonly availablePercent: number; readonly totalBytes: number }
  | { readonly kind: "unread" }
export type HeavyWorkers = { readonly test: number; readonly e2e: number }
/** `sysctl -n kern.memorystatus_level` の出力を読む。0〜100 の整数でなければ `unread`。 */
export function parseMemoryReading(sysctlOutput: string, totalBytes: number): MemoryReading
export function decideHeavyWorkers(input: {
  readonly cores: number
  readonly override?: string
  readonly memory: MemoryReading
  readonly heavy: readonly ("test" | "test:e2e")[]
}): { readonly workers: HeavyWorkers; readonly line: string }
```

- `groupStagesByLock`: 錠の側を `LockedStages` で返す。打ち直しで型の組か重い段のどちらかが空になることがある
- `runGroupsExclusively` を `runWavesExclusively` に置き換え、呼ぶ側（`check.ts`）を移して古い関数を消す。前の波の段が全部決まって（reject も含む）から次の波を起こす。錠を諦めたときは、全部の段を `timedOut` の値で決める
- `runConcurrently`: 錠に `[[typeProgram], heavy.map((stage) => [stage])]` の2つの波を渡す。空の波は渡さない
- `shareWorkers` とモジュールの値 `stageWorkers` をやめる。重い波の最初の段が起きる直前に1回だけ `sysctl -n kern.memorystatus_level` を同期で起こし、`parseMemoryReading` と `decideHeavyWorkers` で決めて1行出す。残りの重い段は同じ値を使う。`runBuffered` は worker の数を引数で受ける
- `workerBudget`・`workersPerStage` は `decideHeavyWorkers` の内側（CPU からの上限と上書きの解釈）に畳み、export を外す
- `pickStagesToStop`（`scripts/dev/lib/check-failure.ts`）は変えない
- `test/architecture/outside-world.test.ts` の `ALLOWED_COMMANDS` に `sysctl` を足す

## 変わる文（書き換えは後段が行う）

- `docs/architecture/testing/e2e-run.md`
  - 「重い段（単体と E2E）を同時に起こし（型のプログラムを読む typecheck と lint だけはこの順に直列）」: 錠の中で型の組を先に走らせ、組の結果が確定してから重い段を同時に起こす
  - 「型のプログラムを読む段（typecheck と lint の直列の組）と重い段（単体と E2E）は、…錠 `verification-lock` を1回占有してから起こし」: 同じ占有の中で、型の組 → 重い段の順に起こす
  - 「2つ合わせてコア数の 80% までに収める（10 コアで各 4、…手元の操作が重く感じたら下の `TSUKUMO_CHECK_WORKER_BUDGET` で予算を下げる）」: 80% は上限で、空きメモリで減らす
  - 「`check` は単体に `--maxWorkers=<n>`、E2E に `--workers=<n>` を同じ数ずつ渡す」から「単体と E2E のそれぞれは `floor(予算 / 2)`、最小 1。」まで: 論点 2〜4 の式・読む時点・上書き・読めないとき
- `docs/readme/configuration.md` の `TSUKUMO_CHECK_WORKER_BUDGET` の行: 既定は CPU からの上限で、空きメモリで減らすこと。指定すると空きメモリを使わないこと
- `scripts/dev/check.ts` の頭のコメントの「型のプログラムを読む `typecheck`・`lint` はこの順に直列に走らせ、ほかのフェーズとその組は同時に起こす」

## 失うもの

- `check --full` の所要が延びる（論点 5。推定で 7〜9 分、1+1 ではさらに延びる）。錠を持つ時間も同じだけ延び、ほかの作業ツリーの待ちが延びる
- 空きの読みは1回なので、重い段の途中でほかのアプリがメモリを使い始めても worker の数は減らない
- worker の数は、単体の終盤（30 秒ほど）の重さのために、単体の全体（ファイルごとに入れ替わる worker は 1つ 0.1〜0.5GB）を絞る
- 式の量（1.9GB・0.4GB・33%）は1台・1回の計測から決めた。機・テストの数・常駐のアプリが変わるとずれる

## 採らなかった案

- **組の並びは今のまま、重い段が型の組の Promise を待つ**: 順序が `check.ts` のクロージャに隠れて `groupStagesByLock` のテストに現れない。単体と E2E が別の時点の空きで配られるか、可変の値を共有する
- **型の組だけを直列にし、worker は CPU からの数のまま**: 型の組の重なりで増えたスワップは 0.50GB で、山の 4.43GB は単体の終盤の worker 4つが単独で作った
- **単体と E2E に重さで分ける（E2E に余りを回す）**: 単体が所要の長い側なので、全体の所要は縮まない
- **下限を 2 にする**: 空きが少ないときにスワップを許す
- **`os.freemem()` や `sysctl` のページ数の組を読む**: 論点 2
- **残す量に余裕を足す（35% など）**: 計測の平常時（level 61〜65）がほぼ 1+1 になり、所要が延びる。余裕は和の側で持つ

## この ADR が改めるもの

- ADR 0146 のステータス（`一部置き換え（→ 0156）`）
- `docs/architecture/testing/e2e-run.md` の錠と worker の予算の項
- `docs/readme/configuration.md` の `TSUKUMO_CHECK_WORKER_BUDGET` の行

## 見直す条件

- 後段の測り直しで、2+2 でもスワップが 0.2GB 以上増えるなら、単体の量（1.9GB）か残す量（33%）を見直す
- `tw ship` の `check --full` の所要の中央値が 10 分を超えたら、単体の終盤の worker の重さ（単体の全件を軽くする案）を改めて検討する
- `tw verify` の所要の中央値が台帳で 1.5 倍を超えたら、関連だけの単体に別の量を置く（関連だけの単体の終盤の重さは測っていない）

## 既存の問題

- 単体の終盤の worker（`isolate: false` の `node` project と推定）は1つ 1.9〜2.8GB に育つ。この ADR は worker の数で抑えるだけで、1つの大きさは変えない
- `pnpm run test` の直打ちは錠を取らない（ADR 0146 の「失うもの」）。計測の間も、`check` の外の vitest らしいプロセスの組が最大 1.4GB 使った
