# ワークフローの契約

ステータス: **正典**。

責務: tsukumo がワークフロー（タスクをフェーズに分けてマージする手順）に対して定める契約 — 受けるツールの名前と引数の意味、
委譲の返却の書式、読む Beads の欄、ワークフローが持つ設定コマンド、並びに置くスキルの契約、ワークフローがしてよいことと tsukumo が読まないもの — を1か所に持つ。
並びに差し込む部品（スキル）を書く人は、まず `docs/architecture/workflow-contract/step-part.md` だけを読めばよい。
読む時: 独自のワークフローを tsukumo に当てるとき、`tsukumo-plugins` のワークフローを直すとき、ツールの引数や Beads アダプタ・設定コマンドを変えるとき、並びに置くスキルを書くとき。
直す時: ツールの引数・委譲の返却の書式とプログレスバーの進め方・Beads の読み取る欄・設定コマンドの形・スキルの契約・読まないものを変えたとき。判断の経緯は
`docs/architecture/adr/0024-no-skill-dependency.md`（並びの話は `docs/architecture/adr/0030-workflow-as-skill-sequence.md`。置き換え先は `docs/architecture/adr/0045-workflow-script-orchestration.md`）、プログレスバー・中間レポートの描き方と差し戻しは `docs/architecture/display.md`「ワークプラン」が持つ。

## このファイルの読み方

「契約とは何か」はこのファイルにあり、ほかの節の本文は子のファイル（`docs/architecture/workflow-contract/`）にある。下の目次で子を1つ特定し、その子のファイルを丸ごと読む。

## 目次

この表は `pnpm run format` が子のファイルの責務の行から書き直すので、手で直さない。

| ファイル                                                  | 説明                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/architecture/workflow-contract/config-and-beads.md` | tsukumo が読む Beads の欄と、ワークフローが持つ設定コマンド（`tw config --schema`・`tw config set`）の形と tsukumo の使い方を持つ。                                                                                                                                                                                                        |
| `docs/architecture/workflow-contract/port-and-return.md`  | tsukumo がワークフローから受ける2つのツール（`work_plan`・`report`）の名前と引数の意味、委譲先の返却（`phase_result`）でのプログレスバーの進め方を持つ。                                                                                                                                                                                   |
| `docs/architecture/workflow-contract/skill-sequence.md`   | 部品（並びに置くスキル、作り手の契約は `docs/architecture/workflow-contract/step-part.md`）を並びに載せて走らせる側の決まり（並びの候補・置ける位置・フェーズを走らせる agent）、返却のツール `phase_result` の引数とフェーズの解き方、ワークフローがしてよいことと tsukumo が読まないもの、利用者独自のワークフローが合わせる相手を持つ。 |
| `docs/architecture/workflow-contract/step-part.md`        | ワークフローの並びに差し込めるスキル（部品）の作り手が守る印・受け取るもの・返すもの・置ける位置・しないことを、このファイルだけで読める形で持つ。                                                                                                                                                                                         |

## 契約とは何か

**契約は、タスクにフェーズがあり、並列に走る部分があり、それがパイプラインのように流れることを受けるツール。** tsukumo が定めるのは
このツールと、委譲先の返却のツール `phase_result` と、読む Beads の欄と、ワークフローが持つ設定コマンドと、並びに置くスキルの契約だけで、ワークフローの手順・道具・それ以外の書式は定めない。

契約を満たすワークフローは、`tsukumo-plugins` のものも利用者独自のものも同じ立場で tsukumo に当てられる。
`tsukumo-plugins` のものは契約に型の合う1つの例で、tsukumo の一部ではない。core は契約だけを見る。

## 検証の記録

tsukumo のサーバが見る、`pnpm run check` の記録（作業ツリーの根の `.check-record.json`）の形。書くのはプロジェクトの検証のスクリプトで、スキルでも `tw` でもない。判断の経緯は `docs/architecture/adr/0046-verification-stages-from-check-record.md`。

- `tree`: 記録を取った作業ツリーの木の SHA（文字列）。サーバは report の時点の木と一致したときだけ記録を使う
- `stages`: 段の配列。各要素の `name`（段名。表示名は持たない）・`result`（`passed`・`carried`・`failed` のいずれか）・`count`（数値。その木で通ったテストの全数）を読む
- `count` は数えた段の `passed` と、同じ木で飛ばした段（前の記録の件数を引き継ぐ）にだけ入る。数えない段・落ちたファイルだけに絞って通した段・`failed` の段には欄を置かない
- `count` の無い旧い記録も読める。形が違う・欄が欠ける記録は無いものとして扱う
- 記録に置くのは段名・成否・件数・木の SHA だけで、会話の中身は入らない
