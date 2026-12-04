# アーキテクチャ詳細

ステータス: **正典**。

責務: 層と機能のエッジ・置き場所の基準・プロトコルの不変条件・動きの順序・安全の境界など、コードを
1ファイル読んでも分からない構造の規則だけを持つ、全体構造の入口。ブラウザ側・キャラクターパック・
テスト・ビルドの詳細は `docs/architecture/` へ、個々の設計判断の本文は `docs/architecture/adr/` へ分けている。
読む時: 新しい機能の置き場所に迷ったとき、層や機能どうしのエッジを確かめたいとき、「なぜ今の形なのか」を確かめたいとき。
直す時: 層・機能のエッジや置き場所の基準を変えたとき、設計判断を新しく記録する・ADR の一覧を更新するとき。

ほかは持ち主へ返す:

| 種類                                 | 返す先                                                    |
| ------------------------------------ | --------------------------------------------------------- |
| コードの写し                         | **削除**（`docs/history/` へ移さない）                    |
| 機能の仕様                           | `docs/architecture/chat-mode.md` / `docs/requirements.md` |
| 経緯と実測                           | `docs/history/`                                           |
| 「なぜこの形か」で残す価値があるもの | 「設計判断（なぜ今の形なのか）」                          |

## このドキュメントの読み方

| 知りたいこと                                     | 見る場所                                           |
| ------------------------------------------------ | -------------------------------------------------- |
| 各関数の引数・戻り値・分岐条件                   | **コード側のドキュメンテーションコメントが正典**   |
| 何をどこに置くか                                 | 「新しいコードを置く場所」（原則1〜5の本文もここ） |
| なぜ今の形なのか（別の形に直そうとする前に読む） | 「設計判断（なぜ今の形なのか）」                   |
| 描画結果をどう検証するか                         | `docs/architecture/testing.md`「手で確かめること」 |
| 要件そのもの（やること・やらないこと）           | `docs/requirements.md` が正典                      |

**各関数の詳しい振る舞いはコード側のコメントが正典。** ここには1〜2行の責務の要約と、
コードを読んでも分からないこと（なぜその置き場所なのか、なぜその案を採らなかったのか）だけを書く。

### このファイルは目次

このファイルは子のファイルの目次と設計判断の ADR の表を持つ入口で、本文は子のファイル
（`docs/architecture/`）にある。下の目次で子を1つ特定し、その子のファイルを丸ごと読む。

**このファイルには「いまどうなっているか」だけを書く。** 却下した案の理由・値の根拠の実測・
覆した決定の記録は `docs/history/` に置き、ここからは1行で参照する（日付は書かない。検査は `test/scripts/document/date-mention.test.ts`）。何を残して何を移すかの表は
`docs/requirements.md`「正典に残すもの・`docs/history/` へ移すもの」。

## 目次

この表は `pnpm run format` が子のファイルの責務の行から書き直すので、手で直さない。

| ファイル                                        | 説明                                                                                                                                                                                                                                                |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/architecture/architecture-map-measure.md` | 地図のファイル（`.architecture-map.json`）の任意の欄 `measures` — 集計期間・集計した物差しの種類・兆候の欄・種類ごとの根拠の欄・対処の類型・並び順・承知した兆候と地図の定義の承知の書式・傾向・成果の入力 — を持つ。                               |
| `docs/architecture/architecture-map.md`         | tsukumo が地図のファイル（`.architecture-map.json`）に対して定める契約 — 置き場・欄と必須か・モジュールの ID とパス・版・作り手の義務・読まないものと読めないとき・モジュールを指す語 — を1か所に持つ。                                             |
| `docs/architecture/browser-box.md`              | `src/browser/` の箱ごとに置くものと import してよい先、上げる・下ろす引き金、領域の機能（枠・画面）と置かれる機能のエッジを持つ（ディレクトリの節の後半と、領域の機能の節）。                                                                       |
| `docs/architecture/browser.md`                  | ブラウザ側（`src/browser/`）の中の規則。                                                                                                                                                                                                            |
| `docs/architecture/build.md`                    | 事前の組み立て、作り直しを押す仕組み（HMR）、足す依存の一覧、リポジトリの外に置いたものを持つ。                                                                                                                                                     |
| `docs/architecture/character-pack.md`           | キャラクターパックの形・探索順・`systemPrompt` の append の並び、画面から書くときの                                                                                                                                                                 |
| `docs/architecture/chat-mode.md`                | レポートを出さない場としての雑談モードの仕様（遡れる幅、記憶の層と忘却、定着、                                                                                                                                                                      |
| `docs/architecture/code-placement.md`           | 新しいコードを置くディレクトリの割り当てと、置き場所を決める原則1〜5の判断材料を持つ。                                                                                                                                                              |
| `docs/architecture/command-procedure.md`        | 画面からのコマンドと読み取りの手続き（oRPC）を、どの機能が受け、どの条件で断るかの置き方と、許す依存のエッジを持つ。                                                                                                                                |
| `docs/architecture/container-presenter.md`      | ブラウザ側の機能（枠・画面・置かれる機能）の中を、振る舞いの種類の数で container / presenter と `hooks/`・`domain/` に割る基準を持つ。                                                                                                              |
| `docs/architecture/conversation-safety.md`      | 会話内容と安全の表（バインド先・Origin・起動トークン・ディスク・ブラウザ側のメモリ・CSP・ログ、雑談の記憶、計測・診断の記録、手元の記録）と、テストのフィクスチャ、表のあとの前提（生の会話・127.0.0.1 の割り切り・`~/.tsukumo/` の再利用）を持つ。 |
| `docs/architecture/core-and-adapter.md`         | 判断（core）と境界（adapter）の境目、SDK に触るファイルの分け方、代の持ち物、ツールで受け取るものと使い捨ての `query()` の形など、1ファイルを読んでも分からない横断の規則を持つ。                                                                   |
| `docs/architecture/directory.md`                | リポジトリのディレクトリの木と、設定・タスク一覧の読み元の置き場、ファイル名の付け方、ページの形を持つ（ディレクトリの節の前半）。                                                                                                                  |
| `docs/architecture/display.md`                  | セリフとレポートの出力分離、レポートの記法の規約、立ち絵・吹き出し・メインビュー・                                                                                                                                                                  |
| `docs/architecture/lib-and-utils-criterion.md`  | どの層の中にも作れる `lib/` と `utils/` に、tsukumo の語彙を名乗らない道具を振り分ける基準と、`utils/` の歯止めを持つ。                                                                                                                             |
| `docs/architecture/overview-and-layer.md`       | 全体構成の前置き（1つのプロセス・データの流れ3本・外へ出る経路を作らないこと・層の図）と、層と依存の向きを持つ。                                                                                                                                    |
| `docs/architecture/runtime-flow.md`             | 起動・接続・依頼・答え待ち・再接続の順序を持つ。                                                                                                                                                                                                    |
| `docs/architecture/screen-design.md`            | 見た目（色・書体・レイアウトの計画とトークン、誰が差せるか、雑談モードの画面、背景、                                                                                                                                                                |
| `docs/architecture/server-feature.md`           | `src/server/` を割る機能の一覧と、どの機能にも属さない共有モジュール、機能どうしの import の規則とエッジの表を持つ。                                                                                                                                |
| `docs/architecture/session-restore.md`          | 復元を新しい形に載せる仕組みと、複数化をやらないこと、ビューの本文の持ち方と再接続を持つ。                                                                                                                                                          |
| `docs/architecture/shared-contract.md`          | サーバとブラウザが共有する契約（イベント・状態・コマンド・フレーム・版）について、コードから読み取れない決定を持つ。                                                                                                                                |
| `docs/architecture/shared-feature.md`           | `src/shared/` を割る機能の置き場と、機能の決め方・エッジの規則を持つ。                                                                                                                                                                              |
| `docs/architecture/stage-item.md`               | キャラビューの席に置くアイテムの一覧と席の選択の置き場と形、画面から足すときの受け取り方と                                                                                                                                                          |
| `docs/architecture/testing.md`                  | 対象ごとのテストの方法、E2E（走らせ方・成果物・シナリオ）、手で確かめる手順を持つ。                                                                                                                                                                 |
| `docs/architecture/workflow-contract.md`        | tsukumo がワークフロー（タスクをフェーズに分けて送り出す手順）に対して定める契約 — 受けるツールの名前と引数の意味、                                                                                                                                 |

## 設計判断（なぜ今の形なのか）

この表は `pnpm run format` が ADR の1行目の題とその次のステータスの行から書き直すので、手で直さない。
各 ADR の題の次の空でない行は `ステータス: 提案` か `採用` か `置き換え済み（→ 00NN）` か `一部置き換え（→ 00NN）` か `廃止`。
`提案` は利用者の決定を待つ ADR で、決まったら `採用` に書き換えるか、採らないなら `廃止` にする。採用後の ADR は凍結し、
判断を改めるときは本文を書き換えず新しい番号で書いて、古いほうのステータスを `置き換え済み（→ 新しい番号）` にする。

決定の一部だけが後の ADR で覆されたときは、古いほうのステータスを `一部置き換え（→ 新しい番号）` にする。覆した ADR が複数なら
`一部置き換え（→ 0091・0093）` のように `・` でつなぐ。ステータス行の次に `覆された決定:` で始まる箇条書きを置き、
1行に「覆した ADR の番号: 覆された決定（節の見出し）」を書く。注の行はステータス行の後ろなので、題の次の空でない行の読み方とぶつからない。
全部の置き換え（`置き換え済み`）でも、置き換えた理由が本文の頭に無ければ同じ注を置いてよい。
前の ADR の決定を覆す ADR を書いたら、同じ変更で前の ADR のステータス行と注も直す。
ステータスと注のほかは、採用後の ADR の本文を書き換えない。

| ファイル                                                                             | 判断                                                                                                                  | ステータス                                                             |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `docs/architecture/adr/0001-render-in-browser.md`                                    | 描く層をブラウザ側へ移す                                                                                              | 採用                                                                   |
| `docs/architecture/adr/0002-render-migration-tech-choice.md`                         | 描く層の移行で決めた技術選択                                                                                          | 採用                                                                   |
| `docs/architecture/adr/0003-orca-owns-worktree.md`                                   | worktree を用意するのは orca で、tsukumo はやらない                                                                   | 採用                                                                   |
| `docs/architecture/adr/0004-turn-number-from-record.md`                              | ターンの通し番号は記録が持ち、位置では決めない                                                                        | 採用                                                                   |
| `docs/architecture/adr/0005-css-module-output-in-temp.md`                            | CSS Modules の成果物は一時ディレクトリへ出して読み、すぐ消す                                                          | 置き換え済み（→ 0006）                                                 |
| `docs/architecture/adr/0006-prebuild-browser.md`                                     | ブラウザ側は事前に組み立てて置く                                                                                      | 採用                                                                   |
| `docs/architecture/adr/0007-vite-build-cli.md`                                       | 組み立ては `vite build` の CLI を子プロセスで起こす                                                                   | 採用                                                                   |
| `docs/architecture/adr/0008-sdk-instead-of-tui.md`                                   | Claude Code の TUI を捨て、SDK で動かす                                                                               | 採用                                                                   |
| `docs/architecture/adr/0009-speech-via-tool.md`                                      | セリフはテキストの規約ではなく、ツール呼び出しで受け取る                                                              | 採用                                                                   |
| `docs/architecture/adr/0010-report-via-tool.md`                                      | レポートはテキストではなく `report` ツールで受け取る                                                                  | 採用                                                                   |
| `docs/architecture/adr/0011-separate-shell-and-app.md`                               | ホスト（Orca か既定のブラウザ）と中身（Web アプリ）を分ける                                                           | 採用                                                                   |
| `docs/architecture/adr/0012-bundle-vendor-library.md`                                | 外部ライブラリは CDN から読まず、同梱して自分で配る                                                                   | 採用                                                                   |
| `docs/architecture/adr/0013-tolerate-missing-display.md`                             | 表示物が1つ欠けても起動失敗にしない                                                                                   | 採用                                                                   |
| `docs/architecture/adr/0014-no-bundled-character-asset.md`                           | キャラクター素材はリポジトリに同梱しない                                                                              | 採用                                                                   |
| `docs/architecture/adr/0015-single-host-port.md`                                     | ホスト依存の操作は1つのポートにまとめる                                                                               | 採用                                                                   |
| `docs/architecture/adr/0016-html-instead-of-terminal.md`                             | 表示はターミナル描画をやめて、すべて HTML にした                                                                      | 採用                                                                   |
| `docs/architecture/adr/0017-serve-from-local-http.md`                                | HTML はローカルの HTTP サーバから配る（ファイルに書き出さない）                                                       | 採用                                                                   |
| `docs/architecture/adr/0018-single-page-view.md`                                     | ビューは1枚のページにまとめる                                                                                         | 採用                                                                   |
| `docs/architecture/adr/0019-layer-as-directory.md`                                   | 層をディレクトリで表し、依存の向きをテストで縛る                                                                      | 置き換え済み（→ 0037）                                                 |
| `docs/architecture/adr/0020-mixed-purity-in-adapter-file.md`                         | 境界のファイルの中に、外の世界に触らない関数が混じっていてよい                                                        | 採用                                                                   |
| `docs/architecture/adr/0021-feature-state-fold-in-feature.md`                        | 機能だけが動かす状態の畳み方は、その機能の shared に置く                                                              | 採用                                                                   |
| `docs/architecture/adr/0022-three-setting-homes.md`                                  | 設定は誰の・何に属する値かで3つの置き場に割る                                                                         | 置き換え済み（→ 0025）                                                 |
| `docs/architecture/adr/0023-local-diagnostic-log.md`                                 | 不具合の経緯は手元の1本の JSONL に、決まった語だけで残す                                                              | 採用                                                                   |
| `docs/architecture/adr/0024-no-skill-dependency.md`                                  | tsukumo はワークフローの契約だけを定め、特定のスキルに依存しない                                                      | 一部置き換え（→ 0045）                                                 |
| `docs/architecture/adr/0025-no-project-settings.md`                                  | プロジェクトの設定を無くし、Beads を前提にする                                                                        | 一部置き換え（→ 0076）                                                 |
| `docs/architecture/adr/0026-session-claim-file.md`                                   | 使用中のセッションは占有ファイルとプロセスの生存で知る                                                                | 一部置き換え（→ 0050）                                                 |
| `docs/architecture/adr/0027-markdown-component-entry.md`                             | 会話の画面の Markdown を部品に上げるときは、遅延読み込みの口を入口にする                                              | 採用                                                                   |
| `docs/architecture/adr/0028-report-block-priority.md`                                | レポートの塊は、内容の形で並べた1本の梯子を上から試して選ぶ                                                           | 一部置き換え（→ 0036・0038）                                           |
| `docs/architecture/adr/0029-usage-review-own-query.md`                               | トークン消費の見直しは、会話とは別の使い捨ての `query()` で走らせる                                                   | 採用                                                                   |
| `docs/architecture/adr/0030-workflow-as-skill-sequence.md`                           | ワークフローを、契約を満たすスキルの並びにする                                                                        | 置き換え済み（→ 0045）                                                 |
| `docs/architecture/adr/0031-report-body-as-regions.md`                               | レポートの本文は欄の構造のままブラウザへ渡し、欄ごとに独立して描く                                                    | 採用                                                                   |
| `docs/architecture/adr/0032-free-html-block.md`                                      | モデルが自由に書いた HTML を、レポートに載せる口は持たない                                                            | 採用                                                                   |
| `docs/architecture/adr/0033-timeline-block.md`                                       | 時刻の軸に行ごとの帯を並べる図は、`timeline` の塊として HTML で描く                                                   | 採用                                                                   |
| `docs/architecture/adr/0034-figure-description-drawn-by-tsukumo.md`                  | 図は書き手が構造を記述し、tsukumo が決まった配色と配置規則で描く                                                      | 採用                                                                   |
| `docs/architecture/adr/0035-optional-figure-plugin.md`                               | 既存の塊で描けない図は、任意の同梱プラグインのスキルが撮った PNG を `image` の塊で載せる                              | 採用                                                                   |
| `docs/architecture/adr/0036-optional-figure-and-preference.md`                       | `report` の `figure` は省ける欄にし、図を置くかの既定は利用者の設定に持つ                                             | 一部置き換え（→ 0087）                                                 |
| `docs/architecture/adr/0037-dependency-cruiser-edge-check.md`                        | 層と機能の辺の検査を dependency-cruiser の宣言に移す                                                                  | 採用                                                                   |
| `docs/architecture/adr/0038-declare-then-decide-form.md`                             | `report` は問いと数を申告させて形は決定表が決め、本文は `body` で受け、差し戻しは文法と数の整合に絞る                 | 一部置き換え（→ 0039）                                                 |
| `docs/architecture/adr/0039-report-via-a2ui-catalog-evidence.md`                     | `report` を A2UI で受けて描く設計の採らなかった案: 書かせる形・部品の切り方・依存の線・移る順                         | 採用                                                                   |
| `docs/architecture/adr/0039-report-via-a2ui-catalog.md`                              | `report` を A2UI のカタログとメッセージで受けて描く                                                                   | 一部置き換え（→ 0042・0077）                                           |
| `docs/architecture/adr/0040-report-staged-drawing.md`                                | `report` の `a2ui` の版を、部品が閉じるたびに草稿として描く                                                           | 一部置き換え（→ 0064）                                                 |
| `docs/architecture/adr/0041-design-system-tokens-and-gallery.md`                     | 画面全体のデザインシステム: 余白・角丸・影・動きのトークンと見本帳                                                    | 一部置き換え（→ 0053）                                                 |
| `docs/architecture/adr/0042-report-leaf-direct-react.md`                             | `report` の内容部品を、Markdown に戻さず React の部品で直接描く                                                       | 採用                                                                   |
| `docs/architecture/adr/0043-report-internal-on-components.md`                        | `report` の内部の表現を `components` に一本化する                                                                     | 採用                                                                   |
| `docs/architecture/adr/0044-e2e-runner-playwright-test.md`                           | E2E のランナーを `@playwright/test` に移し、撮影の道具は待ちの部品だけ借りる                                          | 採用                                                                   |
| `docs/architecture/adr/0045-workflow-script-orchestration.md`                        | タスクの段の進め方を、plugin の dynamic workflows のワークフロースクリプトに移す                                      | 一部置き換え（→ 0079）                                                 |
| `docs/architecture/adr/0046-verification-stages-from-check-record.md`                | 作業の記録の「確かめたこと」の段と件数を、検証の控え `.check-record.json` から木の SHA で照らして運ぶ                 | 採用                                                                   |
| `docs/architecture/adr/0047-compare-relation.md`                                     | 見比べの部品を `Compare` 1つにまとめ、側の中身と `relation` で対等と前後を描き分ける                                  | 採用                                                                   |
| `docs/architecture/adr/0048-report-parameters-and-expressions.md`                    | 触れるレポート: つまみの部品と、独自関数 `expr` の中置の式・名前つきの式で値を結ぶ                                    | 採用                                                                   |
| `docs/architecture/adr/0049-sdk-tool-boundary-and-shared-drawing-vocabulary.md`      | SDK の道具の境界と、ブラウザだけが読むように見える shared の描画の語彙の置き場                                        | 提案                                                                   |
| `docs/architecture/adr/0050-eperm-is-alive.md`                                       | 別の利用者のプロセス（`EPERM`）は生きている扱いに揃え、生死の判定を1つにする                                          | 採用                                                                   |
| `docs/architecture/adr/0051-report-reply-layer.md`                                   | 返す層: レポートの部品を指して「聞く」「頼む」、末尾から「続き」を選ぶ                                                | 一部置き換え（→ 0064・0067・0068）                                     |
| `docs/architecture/adr/0052-astryx-design-system.md`                                 | デザインシステムを Astryx へ移す: テーマの組み立て・CSS の層・`ui/` の部品の当て方                                    | 置き換え済み（→ 0053）                                                 |
| `docs/architecture/adr/0053-astryx-look.md`                                          | デザインシステムを Astryx の見た目に寄せる: 色は tsukumo から写し、形と大きさは Astryx に従う                         | 採用                                                                   |
| `docs/architecture/adr/0054-question-design-human-ai-guidelines.md`                  | 質問の設計を Guidelines for Human-AI Interaction の則から決める                                                       | 採用                                                                   |
| `docs/architecture/adr/0055-report-reply-margin-notes.md`                            | 返す層の見た目: 選んだ所の横の余白に「聞く・頼む」を1つ出し、欄と答えは余白の札にする                                 | 置き換え済み（→ 0067）                                                 |
| `docs/architecture/adr/0056-report-progress-contract.md`                             | レポートと進み具合の契約: 1枚の紙・確かさの台帳・判定・次の手                                                         | 置き換え済み（→ 0059）                                                 |
| `docs/architecture/adr/0057-stage-and-paper-layout.md`                               | 「舞台と紙」の器: 4局面の姿勢・右から重ねる紙・2つの入口・新旧の切り替え                                              | 置き換え済み（→ 0058）                                                 |
| `docs/architecture/adr/0058-three-column-single-stream-evidence.md`                  | 会話の画面の3列と1本の流れの確認記録と採らなかった案: 流れの並び・容器の幅・ぼかしの負荷・候補 B〜H                   | 採用                                                                   |
| `docs/architecture/adr/0058-three-column-single-stream.md`                           | 会話の画面を3列と1本の流れにする: 左の列・会話の流れ・サイドバー                                                      | 一部置き換え（→ 0059・0060・0062・0070・0074・0075・0100・0105・0108） |
| `docs/architecture/adr/0059-progress-and-report-in-stream.md`                        | 進行とレポートの出し方: 帯は位置だけ・「いま」は流れの末尾の1行・お願いは最下部                                       | 一部置き換え（→ 0060・0062・0068・0070・0108）                         |
| `docs/architecture/adr/0060-report-figure-first.md`                                  | 最終レポートを図が先に立つ形にする: 主の図・主張ごとの裏づけ・結果を見て選ぶお願い                                    | 一部置き換え（→ 0062）                                                 |
| `docs/architecture/adr/0061-sidebar-task-stages-and-side-sheet.md`                   | サイドバーのタスク一覧を段とサイドシートにし、タスクのモーダルを一覧モードの表にする                                  | 採用                                                                   |
| `docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys-evidence.md` | 会話の流れの文法の確認記録: 前提を確かめた場所とコマンド                                                              | 採用                                                                   |
| `docs/architecture/adr/0062-stream-grammar-groups-now-line-inquiry-keys.md`          | 会話の流れの文法: 届いた順の1組・動詞で言ういまの行・お伺いの頭と2段の確定・空の入力欄の ↑                            | 一部置き換え（→ 0063・0067・0068・0069・0070・0072・0108・0109）       |
| `docs/architecture/adr/0063-character-voice-place-and-bearing-evidence.md`           | キャラクターの声と姿の確認記録: 前提を確かめた場所とコマンド                                                          | 採用                                                                   |
| `docs/architecture/adr/0063-character-voice-place-and-bearing.md`                    | キャラクターの声と姿: 声の定位置・局面に従う動き・顔を指す尾・押して遡る・表情の出方・いまの様子                      | 一部置き換え（→ 0071・0074・0100・0105）                               |
| `docs/architecture/adr/0064-report-draft-paper-and-margin-on-demand.md`              | 草稿は最終レポートと同じ紙に描き、骨組みは次に届く1か所、余白の列は札のある部品だけ、下書きは依頼の文                 | 一部置き換え（→ 0065・0066・0067）                                     |
| `docs/architecture/adr/0065-report-grid-layout-part.md`                              | レポートの配置の部品に、器の幅で折り返す格子 `Grid` を足す                                                            | 一部置き換え（→ 0067）                                                 |
| `docs/architecture/adr/0066-continue-request-draft.md`                               | 「続ける」の下書きに、書き手が渡す続きの依頼の文を使えるようにする                                                    | 採用                                                                   |
| `docs/architecture/adr/0067-remove-report-ask-and-request.md`                        | レポートの「聞く」「頼む」を外す                                                                                      | 採用                                                                   |
| `docs/architecture/adr/0068-next-step-tray-above-composer.md`                        | 次の一手を入力欄の頭の札の並びにする                                                                                  | 採用                                                                   |
| `docs/architecture/adr/0069-closing-speech-below-paper.md`                           | 締めのセリフを紙の下に置く                                                                                            | 一部置き換え（→ 0074）                                                 |
| `docs/architecture/adr/0070-work-strip-pill-with-now-and-segments.md`                | 進み具合のプログレスバーに、いまの手順と目安の残りをまとめ、下線を進み具合にする                                      | 一部置き換え（→ 0081・0100・0105）                                     |
| `docs/architecture/adr/0071-waiting-line-in-stream.md`                               | 待ちの一言を流れの行に戻す                                                                                            | 一部置き換え（→ 0074）                                                 |
| `docs/architecture/adr/0072-center-read-width-in-center-column.md`                   | 読む幅の組を中央の列の中央に置く                                                                                      | 採用                                                                   |
| `docs/architecture/adr/0073-report-html-export.md`                                   | 最終レポートを HTML の1ファイルに書き出す                                                                             | 採用                                                                   |
| `docs/architecture/adr/0074-latest-speech-in-voice-band.md`                          | 直近のセリフを入力欄の上の声の帯に置く                                                                                | 一部置き換え（→ 0100・0108）                                           |
| `docs/architecture/adr/0075-chat-mode-two-pane.md`                                   | 雑談モードを2ペインに戻し、立ち絵と席をメインへ移す                                                                   | 一部置き換え（→ 0100）                                                 |
| `docs/architecture/adr/0076-gear-preferences-in-state-json.md`                       | 歯車の設定の localStorage の5つを state.json へ寄せる                                                                 | 採用                                                                   |
| `docs/architecture/adr/0077-report-drop-redundant-basic-parts.md`                    | `report` の書き手に見せる部品から、基本の5部品を外す                                                                  | 採用                                                                   |
| `docs/architecture/adr/0078-report-citation-and-term-note.md`                        | レポートの出典を番号札と末尾の一覧で、用語を初出の注で示す                                                            | 採用                                                                   |
| `docs/architecture/adr/0079-workflow-part-contract.md`                               | ワークフローの部品の契約を、印・タスクの ID・結果の語の3つにする                                                      | 採用                                                                   |
| `docs/architecture/adr/0080-report-parts-through-astryx.md`                          | レポートの部品と Markdown の経路も `ui/` を通して Astryx で描く                                                       | 採用                                                                   |
| `docs/architecture/adr/0081-workflow-agents-diagram-in-steps.md`                     | ピルの「手順」の頭に、ワークフローのエージェントの図を出す                                                            | 採用                                                                   |
| `docs/architecture/adr/0082-architecture-map-contract.md`                            | アーキテクチャの地図を、作り手が書く JSON の地図のファイル1つで tsukumo とつなぐ                                      | 一部置き換え（→ 0090）                                                 |
| `docs/architecture/adr/0083-report-type-scale-plan-b.md`                             | レポートの字の段を案B に直す                                                                                          | 採用                                                                   |
| `docs/architecture/adr/0084-expression-role-names-in-system.md`                      | 表情の役割の名をシステムが持ち、パックの語を添える                                                                    | 採用                                                                   |
| `docs/architecture/adr/0085-architecture-map-lanes.md`                               | 地図に実行の境界の区画と横断の帯を、任意の欄 `lanes`・`lane` で足す                                                   | 採用                                                                   |
| `docs/architecture/adr/0086-left-card-session-side-and-detail.md`                    | 左の列の札を「やり取り｜セッション」の切り替えにし、選んだセッションの詳細を札の右隣に開く                            | 採用                                                                   |
| `docs/architecture/adr/0087-figure-escape-rejected-for-chart-preference.md`          | 図派の既定では、図を置かずに材料を表・手順・長い文へ逃がした report を差し戻す                                        | 採用                                                                   |
| `docs/architecture/adr/0088-auto-mode-denial-as-once-grant.md`                       | 自動判定の拒否を最下部のお願いに出し、一度だけの許可で同じ呼び出しを通す                                              | 採用                                                                   |
| `docs/architecture/adr/0089-architecture-map-entrypoints.md`                         | 地図のモジュールに、読み始めるファイルの任意の欄 `entrypoints` を足す                                                 | 採用                                                                   |
| `docs/architecture/adr/0090-architecture-map-layers-and-measures.md`                 | 地図の構造の図に理由・変化・兆候のレイヤーを重ね、改善の物差しを変更履歴とタスクの成果から出す                        | 一部置き換え（→ 0101）                                                 |
| `docs/architecture/adr/0091-architecture-map-layer-switch-and-panel.md`              | 地図のレイヤーは1つだけ選び、量は色を足さない濃淡で、説明の枠は頭を固定し、聞く操作は兆候にだけ置く                   | 一部置き換え（→ 0092）                                                 |
| `docs/architecture/adr/0092-architecture-map-edge-reason.md`                         | 地図の意図したエッジに、理由の任意の欄 `reason` を足す                                                                | 採用                                                                   |
| `docs/architecture/adr/0093-architecture-map-measures-and-signs.md`                  | 地図の契約に、物差しと兆候の任意の欄 `measures` を足す                                                                | 一部置き換え（→ 0101）                                                 |
| `docs/architecture/adr/0094-diary-material-and-day-fields.md`                        | 成果の日記の材料を広げ、「この日の名前」と「できるようになったこと」を日単位の欄で持つ                                | 一部置き換え（→ 0096）                                                 |
| `docs/architecture/adr/0095-report-minimap-middle-modules.md`                        | レポートのミニマップは、変えた中のモジュールを大のモジュールの箱の中に札で描く                                        | 採用                                                                   |
| `docs/architecture/adr/0096-diary-day-name-as-title.md`                              | 日記の「この日の名前」を題にし、しおりを「できるようになったこと」へ溶かす                                            | 採用                                                                   |
| `docs/architecture/adr/0097-usage-proposal-fields-and-tracking.md`                   | 見直しの提案に欄を足して畳み、採用した提案の効果を次の見直しで1回だけ比べる                                           | 採用                                                                   |
| `docs/architecture/adr/0098-cmux-host.md`                                            | cmux のホストを足し、ビューは呼んだペインのタブに、ファイルはプレビューのタブに開く                                   | 採用                                                                   |
| `docs/architecture/adr/0099-architecture-map-outcome-measure.md`                     | 地図の物差しに、タスクの成果（受け入れのやり直し）の種類 `outcome` を足す                                             | 採用                                                                   |
| `docs/architecture/adr/0100-phone-work-screen-parity.md`                             | 狭い画面の仕事画面を広い画面に寄せる: ピルと ≡ の頭・依頼の吹き出し・全身の立ち絵・同じボタン                         | 一部置き換え（→ 0105・0106・0108）                                     |
| `docs/architecture/adr/0101-architecture-map-acknowledgment-and-trend.md`            | 兆候の承知を地図の定義に書き、承知した兆候と傾向を地図のファイルに書き出す。地図の効果は集計しない                    | 採用                                                                   |
| `docs/architecture/adr/0102-diary-nudge-and-reply.md`                                | 白紙の今日だけを区画の中で誘い、日記へのひとことは区画で返して次の日記の材料にする                                    | 採用                                                                   |
| `docs/architecture/adr/0103-browser-app-frame-support-boundaries.md`                 | ブラウザの画面の切り替え・枠・共有の語彙と状態の境界を分ける                                                          | 採用                                                                   |
| `docs/architecture/adr/0104-work-estimate-against-actual.md`                         | 見込みを work_plan の欄で受け取り、結論の行で実際と並べ、倍率をいまの様子で返す                                       | 採用                                                                   |
| `docs/architecture/adr/0105-phone-work-screen-parity-second.md`                      | 狭い画面を広い画面に寄せる第2弾: 背景・席・押せる立ち絵・尾・入力欄の札・2段の頭                                      | 一部置き換え（→ 0106・0108）                                           |
| `docs/architecture/adr/0106-phone-critique-eight-fixes.md`                           | 狭い画面の点検で決めた8件の直し: 札の字・名乗りの縮め・迎える場面のピル・使用量のカード・本文を立ち絵の後ろまで流す形 | 一部置き換え（→ 0108）                                                 |
| `docs/architecture/adr/0107-pstack-task-flow.md`                                     | pstack 流のタスクの流れを、設定の欄 flow の値 pstack として今の流れと切り替えられるように足す                         | 採用                                                                   |
| `docs/architecture/adr/0108-phone-work-stream.md`                                    | 狭い画面の作業中を広い画面の流れに寄せる: 本文ごとの中間レポート・声の1件を受ける吹き出し・流れの末尾のいまの行       | 一部置き換え（→ 0109）                                                 |
| `docs/architecture/adr/0109-phone-redo-answer-on-card-foot.md`                       | 狭い画面の「答え直す」を答えた質問のカードの下端に置く                                                                | 採用                                                                   |
| `docs/architecture/adr/0110-tsukumo-grid-spawns-rooms.md`                            | `tsukumo-grid [N]` を別の bin にし、打った場所で tsukumo を N 個起こして格子に並べ、閉じたら子ごと止める              | 採用                                                                   |
