# アーキテクチャ詳細: サーバの機能と、機能どうしのエッジ

ステータス: **正典**。入口は `docs/architecture.md`（全体構造の入口と、子のファイルの一覧）。

責務: `src/server/` を割る機能の一覧と、どの機能にも属さない共有モジュール、機能どうしの import の規則とエッジの表を持つ。
読む時: サーバに機能を足すとき、機能どうしの import が許されるかを確かめたいとき。
直す時: 機能を足す・消すとき、機能どうしのエッジを変えたとき（機能と許すエッジの一覧は `scripts/shared/feature-registry.ts` が持ち、規則は `.dependency-cruiser.cjs` が組み、表は `pnpm run format` が書き直す）。

## 全体構成

### サーバの機能と、機能どうしのエッジ

`src/server/` は**機能のまとまりで割り、機能の中を層（`core/` と `adapter/`）で割る**。機能の名前は
`docs/glossary.md` の語（単数形）で、**1つの機能 = 1つのディレクトリ**。機能の中は `core/`（判断）と
`adapter/`（境界）の2層で、中身の無い層は作らない。層の下の子は下の「層の下の子ディレクトリ」で切る。機能の中のファイルは
`ls src/server/<機能>/core/ src/server/<機能>/adapter/` が正典で、各ファイルの持ち物はそのファイルの
冒頭のコメント（「core と adapter」）。

| 機能                | 何の機能か                                                                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session/`          | セッションを持つ・起こす・頼む。**各機能の判断を束ねる**（下の「束ねる機能」）                                                                                                     |
| `session-driver/`   | セッションドライバ。契約・SDK の実装・fake driver・メッセージの変換・答え待ち・続きから始める・セッションの占有ファイル                                                            |
| `report/`           | レポートの記法・`report` ツール・検査と差し戻し・部品の使われ方の記録・部品の文法カード                                                                                            |
| `work-plan/`        | ワークプラン。`work_plan`・`phase_result` の説明と判断・差し戻し・委譲ゲート・プログレスバーの位置の文                                                                             |
| `question/`         | 質問。`question_brief` の添え書きの検査と `AskUserQuestion` との突き合わせ・質問の書き方の規約                                                                                     |
| `system-prompt/`    | `systemPrompt` の append の組み立てと、セリフの間合いの規約                                                                                                                        |
| `chat/`             | 雑談モード。作法・記憶・話しかけ・アーカイブ・要約・覚えたこと・定着                                                                                                               |
| `character-pack/`   | キャラクターパックの選択・読み込み・画面からの編集・立ち絵からの生成（使い捨ての `query()`）                                                                                       |
| `diary/`            | 日記。`diary` ツールと保存                                                                                                                                                         |
| `achievement/`      | 成果。終えたタスクを Beads の閉じた課題から数える                                                                                                                                  |
| `usage/`            | 使用量。トークン消費の記録と集計・コンテキストの内訳の記録・プラン使用量の手続き・進行の計測値の記録と集計・見直し（使い捨ての `query()` の走り・2つのツール・前回の結果・見送り） |
| `diagnostic/`       | 診断ログ（不具合の経緯を追う足跡）の書き込みの関数・束ね・保存先と掃除                                                                                                             |
| `host/`             | ホストのポートと cmux・既定のブラウザ・`none` の実装、ホストへ渡す前の門番                                                                                                         |
| `view-server/`      | ビューサーバ。ポートの決定・http・ws・同梱の外部ライブラリ・ブラウザ側の組み立てと開発サーバ                                                                                       |
| `repository/`       | 作業ディレクトリの git リポジトリを読む。`git` を起こす関数・管理下のファイルと行の抜き書き・タスク一覧                                                                            |
| `recommendation/`   | おすすめのカード。候補・出力の検査・キャッシュ                                                                                                                                     |
| `welcome-greeting/` | 迎えの挨拶と反応。書き手・覚え・使い捨ての問い合わせの指示文と検査                                                                                                                 |
| `checkout/`         | チェックアウト。常駐のサーバへの入口か開発用のインスタンスかの判断・開発用のインスタンスのホームの用意                                                                             |
| `workflow-setting/` | ワークフローの設定。`tw` の設定コマンドを起こす関数と読み書きの手続き                                                                                                              |
| `item/`             | キャラビューの席に置くアイテム。一覧と席の保存先の読み書き・素材を配る判断                                                                                                         |
| `architecture-map/` | アーキテクチャの地図。地図のファイルの読み込みと契約の検証・縮尺ごとの箱とエッジの束ね・地図を引く手続き                                                                           |
| `auto-memory/`      | 自動の記憶。コンテキストの内訳から決めた保存先の読み・頭の読み手と並び・閲覧の手続き                                                                                               |
| `resident/`         | 常駐のサーバ。錠前と所在・ログの置き場・端末から切り離しての起動・端末からの頼み（`POST /resident`）の受け渡し・起こし直しの引き継ぎ                                               |
| `task-intake/`      | 受付。あとでやる依頼を預かり、1件ずつドラフトの課題へ登録する                                                                                                                      |
| `worktree/`         | リポジトリの作業ツリー。開いたことのあるリポジトリの覚え・一覧とレーンと様子の読み・作成・消す前の検査と削除・パスごとの進行中の操作の占有                                         |

**機能の下限**: 機能は `core/` と `adapter/` の両方を持つか、`src/shared/<機能>/` を持つ。どちらも
満たさないまとまりは機能にせず、読み手の機能へ入れる。例外は名指しの3つ（`question`・`system-prompt`・
`work-plan`。どれも `core/` だけで shared を持たない）。検査は `test/architecture/server-feature.test.ts`
（例外の一覧 `FEATURE_FLOOR_EXCEPTIONS`）。

**層の下の子ディレクトリ**: `core/`・`adapter/` の直下に子を切り、その子の中にもう1階層まで切れる
（`report/core/rules/prose/` が最深。それより深くは切らない）。切るのは、①同じ家族のファイルが3本以上、
②家族の内部 import が、同じ層（`core/`・`adapter/`）の直下のファイルへの import より多い（shared・他機能・他層・
同じ層の別の子への import は数えない）、③子どうしのエッジが一方向にそろう、の3つが揃うとき。3つは子を切るときの
判定で、切ったあとで数が崩れても子を畳まない。
名前は家族の語（単数形でなくてよい）。`core/`・`adapter/` 直下の子どうしの許すエッジは `scripts/shared/feature-registry.ts` の
`serverChildImports`（規則は `.dependency-cruiser.cjs` の `server-child-edge:`）が持ち、子を切ったら表に1行足す。いまの対象は `serverChildImports` の表に載っている子。

**どの機能にも属さない共有のもの**は、`server/core/` と `server/adapter/` の**直下**に置く
（いまあるものは `ls src/server/core/ src/server/adapter/`。使い捨ての問い合わせの家族は `server/core/query/`）。置いてよいのは**どの機能の語彙も名乗らず、読み手が
2つ以上ある（機能・共有モジュール・配線のどれでも数える）もの**だけで、読み手が1つの機能だけに
なったらその機能へ下ろす（`browser/domain/` と同じ引き金）。

**機能どうしの import の規則**:

- **層の規則が先に効く。** `core/` は、どの機能のものでも `adapter/` を import しない
- **機能 A が機能 B を import してよいのは、下の表にある組だけ。** 共有モジュールはどの機能からも
  読んでよく、**共有モジュールは機能を読まない**
- **層ごとに循環させない。** 機能の `core/` どうしのエッジと、機能の `adapter/` どうしのエッジは、それぞれ
  一方通行（表はその順に並ぶ）。ファイル単位の循環は、型だけの辺も含めて `src/` 全体で
  `.dependency-cruiser.cjs` の `no-circular` が拒む
- **束ねる機能は `session/` の1つ。** `session-manager.ts` は外の世界に触らないので `core` だが、
  各機能の判断（日記・トークン消費・会話のアーカイブ）を読んで1つのセッションに
  まとめる。**外の世界の実装を選んで渡すのは配線（`src/wiring/`）**、
  渡されたものを使って順序と状態を持つのが `session/`、という境目
- **セッションの配線は機能ごとに組み立てる。** `src/wiring/<機能>.ts` の `wire<機能>` が、その機能の
  「`createSessionManager` へ渡す関数の組」（`manager`）と「`createCommandRouter` へ渡す関数の組」（`commands`、
  `session` の関数の一部なら `sessionCommands`）を返し、`startSession` はそれを spread で結ぶだけにする。
  `/rpc` の読む関数を持つ機能は `rpc` も返し、`startSession` がそれを `SessionManager` の読む関数と合わせて、そのセッション1件ぶんのルータに結ぶ。
  セッションが1件も無いあいだの `/rpc` には、`src/wiring/view-delivery.ts` が同じ組に「取れない」を返す関数を足して結んだルータが答える。
  `WiringContext` は `src/wiring/startup-assembly.ts` の `assembleStartup` が作り、`startViewDelivery` と `startSession` の両側の組み立てに渡す。
  サーバに1つのセッションレジストリ（`SessionRegistry`）・占有の共有（`SessionClaimShare`）・迎えの覚え（`WelcomeKeeper`）も `assembleStartup` が作り、
  `startSession` へは共有の `join` が返す1件ぶんの書き置きと、番号の `forSlot` が返す1つぶんの覚えだけを渡す（番号は渡さない）。
  セッションごとの入れ物（キャラクター・成果・リポジトリ・地図・ワークフローの設定・`HEAD`）は、`src/wiring/session-addition.ts` の `assembleSession` が
  セッションの作業場所（`SessionWorkplace`）の cwd から作る。それを起こしてレジストリに加えるのも同じファイルで、開発用のインスタンスの起動時の1件・`POST /resident` の件・手続き `sessionRegistry.add` の件が同じ関数を通る。保存から戻す件は、番号を決めてから起こす `src/wiring/session-restoration.ts` が同じ組み立てを使う。
  機能を足すときに触るのは、その機能の組み立てと、結ぶ行だけ。関数の揃いは結ぶ側の型検査が見る。
  2つ以上の組み立てが読むサーバに1つの値（時計・疑似セッション・会話のアーカイブ・使い捨ての問い合わせの足跡）だけを
  `WiringContext`（`src/wiring/wiring-context.ts`）にまとめて渡し、セッションごとの値（作業先・引き継ぐ環境）は
  `SessionWorkplace`（`src/wiring/session-workplace.ts`）で渡す。1つの組み立てしか
  読まないもの（成果の入れ物・`.beads` の印の読み手など）はその組み立ての引数に渡す。
  各欄が2つ以上の `src/wiring/*.ts` から読まれることは `test/architecture/wiring-context.test.ts` が見る。組み立てどうしの受け渡しは関数で渡す（起こす組み立てが代を起こすたびに
  日記の組み立ての `noteLaunched` を呼ぶ）。`createSessionManager` の引数を機能ごとの束に変える案は
  採らない（`session-manager.ts` は割らない。`docs/architecture/adr/0021-feature-state-fold-in-feature.md`）。
  配線の組み立て（関数の組を返して結ぶこと）には単体テストを持たない（守る振る舞いは E2E が本物のプロセスで、関数の揃いは型検査が守り、
  単体で書くには adapter を差し替える本番に要らない関数が要る）。`test/wiring/` に単体テストを持つのは、配線の中で分岐する判断だけで、
  種類は次の6つ: ルーターの振り分け（`createCommandRouter`・`createServerRouter` が手続きを機能の関数へ渡し、受け付けない場面を拒否で返す。`router*.test.ts`）・
  駆動ごとの実装の選択（疑似セッションか本物か・`chooseTw`）・起動の順序（`startup-order.ts`）・失敗の畳み込み（`foldPortFailure`）・
  足跡（`wireDiagnostic`）・待ちの時間切れ（`wirePresentScene`）。どれも本番と同じ口（関数の引数・配線の欄・ホームの保存先の環境変数）で
  外の世界を替えて書け、差し替えのための関数を足さない
- **番号の指す1件へ渡すのは、`/ws` と `/rpc` の入口だけ。** レジストリの1件（`StartedSession`）は、自分のコマンドのルータと読み取りのルータの受け口を1つずつ持ち、
  入口（`view-server/adapter/rpc/session-socket.ts`・`rpc-bridge.ts`）がヘッダの番号で1件を引いて要求を渡す。
  機能の手続きは「自分のセッション」だけを知り、番号を受け取らない。
  番号を見ない手続き（押し出しの `frame`・レジストリとサーバを扱う `sessionRegistry`・受付の `taskIntake`）は、サーバに1つのルータ（`createServerRouter`）が先に受ける
- **Agent SDK を import してよいのは、機能の `adapter/` の直下（または `adapter/sdk/`。`usage/` は `adapter/review/` も）の `sdk-` で始まるファイルだけ**
  （原則3）。1つの箱にはまとめない（「core と adapter」）。
  例外は共有モジュールの `server/adapter/` 直下の `sdk-` で始まる、どの機能の語彙も名乗らない使い捨ての問い合わせの関数
- **tsukumo の MCP のツールは、判断と SDK の境界を分けて置く。** 引数を受けて何を返すかの判断はツールの持ち主の機能の `core/` に置き、
  zod の形に説明文を付けて SDK の `tool()` で包み、`mcpServers` に載せる境界のファイル（`sdk-*-tool.ts`）は、載せる機能（`session-driver`）の
  `adapter/sdk/` に置く。ツールの名前は複数の機能が読むので、共有モジュールの `src/server/core/tsukumo-tool-name.ts` に置く（「core と adapter」）
- **機能を足すときは、`scripts/shared/feature-registry.ts` の `serverFeatureImports` に1行足す**
  （`.dependency-cruiser.cjs` の機能の規則と `test/architecture/feature-graph.ts` の機能の一覧はここから作られる。
  知らない機能のディレクトリと、`core/` `adapter/` の外に置いたファイルは `test/architecture/server-feature.test.ts` が落とす）。
  下の表もここから書き直される

#### 機能どうしのエッジの表

<!-- feature-edge-table:start -->

| 機能（import する側） | 読んでよい機能                                                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session`             | `session-driver` `chat` `diary` `usage` `diagnostic` `character-pack` `report` `repository`                                                                                                             |
| `system-prompt`       | `session-driver` `chat` `report` `work-plan` `question`                                                                                                                                                 |
| `view-server`         | `session` `resident`                                                                                                                                                                                    |
| `resident`            | `host`                                                                                                                                                                                                  |
| `chat`                | `character-pack`                                                                                                                                                                                        |
| `usage`               | `session-driver`                                                                                                                                                                                        |
| `session-driver`      | `report` `work-plan` `question` `architecture-map`                                                                                                                                                      |
| `diary`               | `repository`                                                                                                                                                                                            |
| `achievement`         | `repository`                                                                                                                                                                                            |
| `worktree`            | `repository` `usage`                                                                                                                                                                                    |
| `checkout`            | `character-pack`                                                                                                                                                                                        |
| そのほか              | —（葉。`diagnostic` `character-pack` `host` `repository` `recommendation` `welcome-greeting` `workflow-setting` `report` `item` `architecture-map` `auto-memory` `work-plan` `question` `task-intake`） |

<!-- feature-edge-table:end -->

表は `scripts/shared/feature-registry.ts` の `serverFeatureImports` から `pnpm run format` が書き直す。使われない組を落とす検査は持たない（`docs/architecture/adr/0037-dependency-cruiser-edge-check.md`）。
エッジが `core` と `adapter` のどちらからどちらへ向かうかは表に持たず、実際の import が正典。
