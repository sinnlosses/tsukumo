# pstack 流のタスクの流れを、設定の欄 flow の値 pstack として今の流れと切り替えられるように足す（2026-12-02）

ステータス: 一部置き換え（→ 0127・0183）

覆された決定:

- 0127: `flow` の値1つで全タスクの流れを決めること（論点 7 の前提になる選び方の部分）
- 0183: opus の agent を起動する `effort` の値 `xhigh`（「論点 3」）

**`tw config` の `flow` に値 `pstack` を足し、着手の印のあとの段を、tsukumo-plugins の2本目のワークフロースクリプト `pstack-flow` で進める。段は 設計 → 実装の段 → 検証 → 送り出し で、1件ごとの振り返りは無い。委譲先は導入した pstack の `pstack:poteto-agent` をそのまま起こし、依頼文の1行目で pstack の `worker.md` を読ませる。受け入れ役の代わりに、書き手と別の `poteto-agent` が実物の面で `PASS`・`PASS+NOTES`・`FAIL` を返す。`flow=script` の流れ（`task-flow`）は変えず、欄を `script` に戻せば今の流れに戻る。**

利用者は pstack（cursor/plugins の `pstack`、MIT）の流儀にできる限り則ったタスクの流れを試し、ADR 0045「6. 観察の基準」の物差しで今の流れと比べたい。2026-12-02 の会話で利用者が決めたこと（翻訳せずプラグインをそのまま読む・全役 opus xhigh・1件ごとの振り返りを外す・10件ほど送ってから決める）は、この ADR の前提として蒸し返さない。tsukumo の本体は契約（`work_plan`・`phase_result`・Beads の欄。ADR 0024・ADR 0079）しか見ないので、この ADR が変えるのは tsukumo-plugins の流れと `tw` だけで、tsukumo の本体は変えない。

## 何が困っていたか

- **流れが1つしか選べない。** `FLOW_VALUES` は `script` だけで、別の流儀を試すには `task-flow` を書き換えるしかない。書き換えると今の流れに戻せない
- **pstack はそのままでは tsukumo の流れに載らない。** pstack はメインが設計して PR を開く前提で書かれ、`phase_result`・`tw step`・`tw finish` の口を知らない
- **流れごとに数えられない。** `tw metrics` は台帳に流れが無く、試した流れと今の流れを同じ物差しで比べられない

## 前提の裏取り

pstack の版は `0.15.50`（`~/.claude/plugins/installed_plugins.json` の `pstack@cursor-plugins`）。tsukumo-plugins は `vendor/tsukumo-plugins` の版を読んだ。以下「読み替えの文書」は、pstack の置き場の `docs` の下にある Claude Code 向けの読み替え（`harness/claude-code.md`）を指す。

| 論点 | 前提                                                   | 確かめた場所                                                                                | 結果                                                                                                                                                                                   |
| ---- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | pstack では設計をメインが持つ                          | pstack の `skills/poteto-mode/playbooks/feature.md` の手順1〜4、`skills/architect/SKILL.md` | メインが筋を辿り（Trace）、`architect` でデータの形を決め、実装だけを委譲する。`architect` は形を2つ描いて1つ選ぶ                                                                      |
| 1    | 計画の段の数はワークフロースクリプトの中で変えられない | `vendor/tsukumo-plugins/skills/next-task/script-flow.md` 手順1a                             | 計画の書き直しはワークフロースクリプトを起こす前にメインが済ませる。中で書き直すと段の数が tsukumo に届かない                                                                          |
| 1    | `tw plan-phases` の段は並びの名前から組む              | `skills/task-model/scripts/core/taskfile.py` の `work_plan_phases`                          | `implement` を `## やること` の段（id `impl-<n>`）に展開し、`accept`・`retrospect`・`ship` を続ける。`flow` の引数は委譲（`delegate`）かメイン（`main`）で、設定の `flow` とは別のもの |
| 1    | 設定の `flow` の値は今は1つ                            | `skills/task-model/scripts/core/layout.py` の `FLOW_VALUES`                                 | `("script",)` だけ。旧い値 `skills` は読むとき `script` に直す                                                                                                                         |
| 2    | タスクの種類は4つ                                      | `skills/task-model/WORKFLOW.md`「kind（種類）」                                             | `bug`・`feature`・`refactor`・`docs`。種類の無いタスクもある                                                                                                                           |
| 2    | プレイブックは22本                                     | pstack の `skills/poteto-mode/SKILL.md`「Playbooks」                                        | Feature・Bug fix・Refactoring のほか、文書だけの変更に当たるものは無い。当たらないものは `figure-it-out` へ回す決まり                                                                  |
| 3    | `poteto-agent` は道具を絞らない                        | pstack の `agents/poteto-agent.md`                                                          | frontmatter に `tools` が無く、`model` は Cursor の名前。最初に `poteto-mode` の `SKILL.md` を全部読む                                                                                 |
| 3    | 委譲先への依頼の1行目は決まっている                    | pstack の `skills/poteto-mode/SKILL.md`「Non-negotiables」、`worker.md`                     | 1行目は `Read <path>/worker.md before anything else.`。`worker.md` は「依頼文の基準が全て」「人に聞くツールを呼ばない」                                                                |
| 3    | Claude Code ではモデルを毎回渡す                       | 読み替えの文書の「Subagent fields」「Models」                                               | `pstack:poteto-agent` を起こすたびに `model` と `effort` を渡す。`claude-opus-5-5-xhigh-fast` は `opus`・`xhigh`                                                                       |
| 3    | 関門の hook は agent の種類を見ない                    | `skills/task-model/scripts/tw/agent_scope.py`、`hooks/hooks.json`                           | `commit-guard`・`handback-guard` は `agent_id` があれば掛かる。`lap-hook` の `SubagentStart` は `general-purpose`・`implementer`・`no-delegate`・`retrospector` だけ                   |
| 3    | 段の所要は journal のラベルから写す                    | `skills/task-model/scripts/core/flow_journal.py` の `stage_of`                              | `実装`・`直し <n>` が `delegate`、`受け入れ <n>` が `review`、`振り返り` が `retro`。ほかのラベルは数えない                                                                            |
| 4    | pstack の検証は書き手と別の agent が実物で動かす       | pstack の `playbooks/shipping.md` 手順1                                                     | 書いていない agent が使う人と同じ面で動かし、`PASS`・`PASS+NOTES`・`FAIL` を返す。CI とボットの承認は判定に数えない                                                                    |
| 4    | 今の受け入れは差し戻し2回まで                          | `workflows/task-flow.js` の `REJECT_LIMIT`、`agents/acceptor.md`                            | 受け入れ役は書き換えず、`tw accept-hook` が準備と締めを打つ。直しは実装役が行う                                                                                                        |
| 4    | `tw finish` は受け入れの控えを要しない                 | `skills/task-model/scripts/tw/tw_finish.py` の `_changed_after_accept`                      | 並びの `accept` より後ろに独自の段があるときだけ控え（`accepted`）を照らす                                                                                                             |
| 5    | 落ちる再現を先にコミットする                           | pstack の `playbooks/bug-fix.md` 手順5                                                      | 落ちる再現をコミットの履歴で直しより前に置く                                                                                                                                           |
| 5    | 委譲先はコミットできない                               | `hooks/hooks.json` の `commit-guard`、`tw ref-guard`                                        | 着手の印が立った作業ツリーでは `git commit` を拒む。送り出しは `tw finish` がコミット1つにする                                                                                         |
| 5    | `decisions.tsv` は作業の置き場に置く                   | pstack の `skills/show-me-your-work/SKILL.md`「Where it lives」                             | 既定は作業ディレクトリの `decisions.tsv` か `.audit/<task-slug>.tsv` で、git に入れない。追記だけで書き換えない                                                                        |
| 5    | 申し送りは追記で残る                                   | `skills/task-model/scripts/tw/tw_relay.py`                                                  | Beads のコメントに積み、読むと鍵ごとの最後の1つが返る                                                                                                                                  |
| 6    | pstack の置き場は版つき                                | `~/.claude/plugins/installed_plugins.json`                                                  | `pstack@cursor-plugins` の `installPath` が `~/.claude/plugins/cache/cursor-plugins/pstack/0.15.50`                                                                                    |
| 6    | `cursor-team-kit` は入っていない                       | `~/.claude/plugins/installed_plugins.json`                                                  | `@cursor-plugins` は `pstack` だけ。`/deslop`・`control-ui`・`control-cli` は無い                                                                                                      |
| 7    | 台帳は流れを区別しない                                 | `skills/task-model/scripts/tw/tw_claim.py`、`core/metrics.py`                               | `claim` の出来事は `flow` を持たない。`tw metrics` は流れで絞れない                                                                                                                    |
| 7    | 比べる物差しは ADR 0045 にある                         | `docs/architecture/adr/0045-workflow-script-orchestration.md`「6. 観察の基準」              | 所要の中央値（基準線の 1.25 倍以内）・`verify_per_task` と `ship_verify_failed`・差し戻しの合計・切り戻しの条件                                                                        |

## 決めたこと

### 段の並び

`flow=pstack` の `tw plan-phases` は次の並びを返す。`tw config` の `steps` は読まない（独自の段も振り返りも走らせない）。`delegatedRange` は設計から検証まで（`first` は設計の位置、`count` は実装の段の数 + 2）。

| 順   | 段の id     | 段の名前                 | 走らせるもの                                                                                   | `phase_result` を呼ぶもの               | journal のラベル       |
| ---- | ----------- | ------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------- | ---------------------- |
| 1    | `architect` | 設計                     | `pstack:poteto-agent`（opus xhigh）                                                            | 設計の agent                            | `設計`                 |
| 2〜  | `impl-<n>`  | `## やること` の段の名前 | `pstack:poteto-agent`（opus xhigh）。全段を1体が順に進める                                     | 実装の agent（段ごと）                  | `実装`                 |
| 続き | `verify`    | 検証                     | 書き手と別の `pstack:poteto-agent`（opus xhigh）。`FAIL` なら直しの agent を挟んで新しい検証役 | 最後に通した検証役                      | `検証 <n>`・`直し <n>` |
| 最後 | `ship`      | 送り出し                 | メインが `tw finish`                                                                           | メイン（`report` の `workPlanClosing`） | —                      |

計画が未登録・古いときの `計画` の段（`plan`）は今の流れと同じく実装の段の前に置き、書き直しはワークフロースクリプトを起こす前にメインが済ませる（`script-flow.md` 手順1a と同じ）。

### 論点 1: 登録時の `## やること` と pstack の architect — 計画は筋の下書きにし、設計の段が段の数を変えずに中身を詰める

**採る: 登録時の `## やること` を「筋と検証の単位の下書き」として使い、実装の段（`impl-<n>`）はそこからそのまま出す。実装の前に設計の段を置き、`poteto-agent` が Feature・Bug fix などのプレイブックの「筋を辿る」「`architect` でデータの形を決める」を行う。決めた形（データの形・形の候補2つと選んだわけ・Feature の throughput checkpoint の4項目）は `tw relay <ID> 設計` に書く。段の中身を詰めるために `## やること` を `tw edit` で直してよいが、段の数と並びは変えない。数を変えないと形が通らないと分かったら、設計の段で止め（`{ stopped: true, phase: "architect" }`）、メインが手順1a と同じ書き直しをしてから起こし直す。**

- pstack は「設計はメインが持ち、実装を委譲する」。ワークフロースクリプトは考えないので、メインの役の設計を、実装と別の agent の段として置く。設計と実装が別の agent なので、プレイブックの「書いた者と見る者を分ける」も保てる
- 段の数を変えないのは、範囲の数が `work_plan` で tsukumo に先に届くため（前提の裏取り）
- 実装の段ごとの `tw step` は pstack の Sequence Verifiable Units（小さな単位ごとに確かめてから次へ）と同じ形なので、そのまま使う

採らなかった案:

- **計画を使わず、実装の段を1つ（`impl`）にして `poteto-agent` に任せる**: 帯が段ごとに進まず、`tw step` の検査も効かない。今の流れと段の所要を比べられない
- **設計をメインがワークフロースクリプトの前に行う**: メインの文脈が設計の調べで膨らみ、`/loop` の周を重ねるほど重くなる。計画の書き直し（手順1a）と役が重なる
- **計画をそのまま縛りとし、設計の段を置かない**: Feature の手順2（`architect`）を飛ばすことになり、pstack に則る狙いから外れる

### 論点 2: プレイブックの振り分け — 種類で決める表を固定し、当たらなければ Feature

**採る: ワークフロースクリプトが `tw show` の種類から次の表でプレイブックを1つ決め、設計・実装・検証の依頼文に `playbooks/<名前>.md` の絶対パスを書く。種類が無いときは Feature。**

| 種類       | プレイブック                    | 足すこと                                                                                                  |
| ---------- | ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `bug`      | Bug fix（`bug-fix.md`）         | 論点 5 の再現の扱い                                                                                       |
| `feature`  | Feature（`feature.md`）         | —                                                                                                         |
| `refactor` | Refactoring（`refactoring.md`） | —                                                                                                         |
| `docs`     | Feature（`feature.md`）         | 依頼文で `technical-writing` スキルを読ませる（pstack の Non-negotiables の「Docs → technical-writing」） |
| 無し       | Feature（`feature.md`）         | —                                                                                                         |

- 振り分けが表で決まるので、同じタスクはいつも同じプレイブックで走り、流れどうしの比べ方がぶれない
- 送り出しまでのプレイブック（Opening a PR・Shipping）は走らせない。送り出しは `tw finish`（下の対応表）

採らなかった案:

- **設計の agent が本文を読んでプレイブックを選ぶ**（pstack のメインの振り分けと同じ）: 選び方がぶれ、10件の比べ方に揺れが混ざる。選んだプレイブックを数える口も要る
- **当たらないものを `figure-it-out` へ回す**: `figure-it-out` は大きく横断する無人の作業のためのもので、`tw` が小さく切った1件には大きすぎる
- **`docs` を Investigation に当てる**: Investigation は読むだけで変更を作らない

### 論点 3: 委譲先の型 — `pstack:poteto-agent` をそのまま起こし、tsukumo の口は依頼文の基準に書く

**採る: 設計・実装・直し・検証の agent はすべて `agentType: "pstack:poteto-agent"` で起こし、`model`・`effort` を毎回渡す（`opus`・`xhigh`。`fable` は同じ依頼で opus が2回落ちたときだけで、`effort` は `high`）。依頼文の1行目は `Read <pstackRoot>/skills/poteto-mode/worker.md before anything else.`、続けて `poteto-mode` の `SKILL.md` の絶対パスとタスクの目的、選んだプレイブックの絶対パス、読み替えの文書 の絶対パスを書く。tsukumo の口（`phase_result` の `step`・`tw step`・`tw verify`・`tw relay <ID> 実装`・`SendMessage({ to: "main" })`・`StructuredOutput` の形）は、依頼文の「基準」として書く。**

- `worker.md` の「依頼文の基準が全て」は、口を基準に書けば両立する。基準に書いたものは、`worker.md` の「基準の上に関門を足さない」に当たらない
- `worker.md` の「人に見せる問いのツールを呼ばない」は、今の `ask-guard` と同じ向き。`SendMessage({ to: "main" })` は流れの中のメインへの進みの1行で、人への問いではないので両立する
- 道具は絞らない（`poteto-agent` の定義のまま）。関門の hook（`commit-guard`・`handback-guard`）は agent の種類を見ずに掛かるので、コミット・シェルでの書き換え・検証コマンドの直打ちは今と同じく拒まれる
- `lap-hook` の `SubagentStart` は `poteto-agent` に掛からないが、段の所要は journal のラベル（段の並びの表）から `tw flow-result` が写すので、`lap` が無くても数えられる

採らなかった案:

- **`tsukumo-workflow` に `worker.md` を読ませる新しい型を足す**: `poteto-agent` の定義を写すことになり、「翻訳せずそのまま読む」から外れる。pstack の版が上がるたびに写しがずれる
- **`general-purpose` に `worker.md` を読ませる**: `poteto-agent` の定義が「`generalPurpose` に替えると `SKILL.md` を読まずにずれる」と退けている
- **今の `tsukumo-workflow:implementer` に pstack の文書を読ませる**: 道具の許可の列と実装の決まり（`implementer-brief.md`）が pstack の決まりと重なり、どちらが先かがぶれる

### 論点 4: 別の検証役 — 受け入れ役の代わりに置き、`FAIL` は新しい agent の直しに戻す

**採る: 受け入れの段（`tw accept`・受け入れ役）を走らせず、検証の段を置く。検証役は書き手と別の `poteto-agent` で、`## 完了条件` を基準に、変えたものを実物の面で動かす（画面は tsukumo の `capture-view` で撮る、CLI は打つ、文書は本文を読む）。判定は `PASS`・`PASS+NOTES`・`FAIL` の3つ。`FAIL` なら、新しい `poteto-agent` に元の依頼・検証役の理由・前の報告を渡して直させ（pstack の Fresh subagents by default）、直しは `tw verify` を通してから返す。直しのあと、また新しい検証役を起こす。直しは2回まで（今の差し戻しの上限と同じ）で、2回目の直しは同じ依頼で opus が2回落ちたあとなので `fable` で起こす。3回目の `FAIL` で `{ stopped: true, phase: "verify", reason }` を返す。`PASS+NOTES` の注は直さず、報告に写す。**

- pstack の Shipping は「書いていない agent が使う人と同じ面で動かした判定だけを数える」。今の受け入れ役は差分と規約の審査で、実物の面で動かすことを主にしない
- `worker.md` は「基準の上に関門を足さない」。受け入れ役と検証役を並べると関門が2つになる
- `tw finish` は受け入れの控えを要しない（前提の裏取り）ので、受け入れの段を外しても送り出せる
- 検証役の判定は `StructuredOutput` の `verdict`（`PASS`・`PASS+NOTES`・`FAIL`）で返し、journal から台帳の `flow_stage` に写すとき、`FAIL` を差し戻しとして数える（論点 7）

採らなかった案:

- **受け入れ役と検証役を両方走らせる**: 関門が2つになり、`worker.md` の決まりと合わない。所要も膨らみ、比べたい差が流れの違いか関門の数かが分からなくなる
- **今の受け入れ役（`tw accept`）をそのまま使う**: 受け入れ役は実物で動かす判定ではなく、pstack の検証の形（3つの判定）とも合わない
- **`FAIL` の直しを最初の実装の agent に続けさせる**: pstack は直しも新しい agent に任せる。前の agent の文脈の思い込みが直しに残る

### 論点 5: 落ちる再現と `decisions.tsv` — 再現はコミットにせず記録で残し、判断の記録は申し送りに積む

**採る: Bug fix の「落ちる再現を直しより前にコミットする」は、コミットを分けず、実装の agent が再現のテストを先に書いて落ちることを確かめ、落ちた出力と通った出力を `tw relay <ID> 実装` に写すことで代える。判断の記録（pstack の show-me-your-work の `decisions.tsv`）は、同じ列（`ts`・`phase`・`decision`・`why`・`evidence`・`result`）の TSV を申し送りの鍵 `判断` に置く。書く agent は最後の申し送りを読んで行を足し、全体を書き戻す（申し送りは Beads のコメントに積まれるので、前の版も消えない）。検証役は判定の前にこの記録を読む。**

- 着手の印の立った作業ツリーでは委譲先がコミットできず、送り出しは `tw finish` がコミット1つにする（前提の裏取り）。履歴の順で示す代わりに、落ちた・通った出力の対で示す
- 申し送りは作業ツリーの外（Beads）にあるので、作業ツリーを汚さず、作業ツリーの引き継ぎでも消えない
- 記録の行は判断と根拠の場所だけを書き、会話の文面を写さない（`docs/coding-standards/conversation-content.md`「会話内容の扱い」）

採らなかった案:

- **委譲先にコミットを許す**: 関門（`tw ref-guard`）を外すことになり、送り出しの形（コミット1つ）も崩れる
- **再現のテストを先に主ブランチへ送る**: 落ちるテストが主ブランチに入り、検証コマンドが通らなくなる
- **作業ツリーに `decisions.tsv`・`.audit/` を置く**: 未追跡のファイルが `tw claim` の `DIRTY` や送り出しに紛れ、作業ツリーの引き継ぎで消える。`.gitignore` を足すと別の変更が要る
- **共有の git ディレクトリにファイルで置く**: シェルでの追記は関門に拒まれ、読む口も `tw` に無い

### 論点 6: pstack の置き場 — メインが導入の記録から解き、無ければ起こさずに止める

**採る: `/next-task` の pstack 流の手順（`pstack-flow.md`）で、メインが `~/.claude/plugins/installed_plugins.json` の `pstack@cursor-plugins` の `installPath` を読み、`skills/poteto-mode/SKILL.md`・`worker.md` と 読み替えの文書 があることを確かめてから、その絶対パスをワークフロースクリプトの `args.pstackRoot` に渡す。記録が無い・ファイルが欠けるときは、ワークフロースクリプトを起こさず `tw release` して、`flow` を `script` に戻すか pstack を入れ直すよう報告する。ワークフロースクリプトも `pstackRoot` が無ければ agent を起こさず `{ stopped: true, phase: "architect", reason }` を返す。**

- 導入の記録はいま有効な版を指す。版が上がれば次の着手から新しい版を読む
- ワークフロースクリプトはファイルを読めないので、解くのはメインの手順に置く

採らなかった案:

- **キャッシュの版を並べて一番新しいものを選ぶ**（`poteto-agent` が Cursor で探すやり方）: 消し残った古い版や、入れかけの版を選びうる
- **pstack を tsukumo-plugins に写して置く**: 「翻訳せず導入したものをそのまま読む」から外れ、版の追従が手作業になる
- **ワークフロースクリプトに版つきのパスを書く**: 版が上がるたびに壊れる

### 論点 7: 比べ方の記録 — 着手の出来事に流れを残し、`tw metrics` を流れで絞る

**採る: `tw claim` が台帳に書く `claim` の出来事に、着手の時点の `flow` の値を欄 `flow` で残す。欄の無い旧い出来事は `script` と読む。`tw metrics` と `tw metrics --stages` に `--flow <値>` を足し、その流れで着手した件だけで同じ形の数を出す（付けなければ今と同じ出力）。journal のラベルは `設計` を `delegate`、`検証 <n>` を `review` に写し、検証の `FAIL` を差し戻しとして数える。比べ方は ADR 0045「6. 観察の基準」の4つを流用し、基準線は同じ期間の `--flow script` の難しさごとの中央値。pstack 流で10件ほど送ったら、人が続けるか戻すかを決める。自動で `flow` を戻さない。**

- 流れを決めるのは着手の時点（`/next-task` が着手の印のあとに `flow` で分かれる）なので、着手の出来事に残すのが一番近い。途中で欄を切り替えても、その件がどちらで走ったかが変わらない
- pstack 流は全役 opus で走るので、難しさの違いは所要の差に出にくい。難しさごとに比べる形は ADR 0045 のまま残し、件数の内訳は報告に添える

採らなかった案:

- **送り出しの出来事に流れを残す**: 止まった件・戻した件が数に入らず、着手から送り出しのあいだに欄を切り替えると違う流れに数える
- **journal のラベルから流れを推す**: 止まった件や段の名前の変更で外れる。推した結果を数の根拠にできない
- **流れごとに台帳のファイルを分ける**: 読む側（`metrics.py`・`tw status`・振り返りの材料）を全部直すことになる

### pstack どおりにできない点の対応表

| pstack の決まり                                                                 | この流れでの扱い                                                                                                     | わけ                                                                                  |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 依頼を22本のプレイブックへ振り分ける                                            | 種類の表で4本（Feature・Bug fix・Refactoring と、文書は Feature）に絞る（論点 2）                                    | 振り分けのぶれを比べ方に混ぜない                                                      |
| メインが筋を辿り `architect` で形を決める                                       | 設計の段の agent が行う。段の数は変えない（論点 1）                                                                  | ワークフロースクリプトは考えず、段の数は先に届く                                      |
| `Commit liberally`・小さく並べたコミット・落ちる再現を先に                      | コミットは `tw finish` の1つ。段ごとの `tw step` と、落ちた・通った出力の対で代える（論点 5）                        | 委譲先のコミットは関門が拒む。送り出しの形はコミット1つ（AGENTS.md「Git運用」）       |
| PR を開く（Opening a PR）・PR ごとに検証して積み上げを送る（Shipping）          | PR は作らず、「検証の済んだコミット1つ」を `tw finish` で送る                                                        | AGENTS.md「Git運用」                                                                  |
| 検証は書いていない agent が実物の面で（`control-ui`・`control-cli`）            | 検証の段の `poteto-agent` が、画面は `capture-view`、CLI は実行で確かめる（論点 4）                                  | `cursor-team-kit` は入っていない                                                      |
| コミットの前に `/deslop`、レビューの前に `no-comments`                          | `/deslop` は飛ばす。`no-comments` は pstack にあるので実装の依頼文で読ませる                                         | `cursor-team-kit` は入っていない                                                      |
| 判断の記録 `decisions.tsv` を作業ディレクトリに                                 | 申し送りの鍵 `判断` に積む（論点 5）                                                                                 | 作業ツリーを汚さず、引き継ぎで消えない                                                |
| 判断の記録を別の会社のモデルに見せる（show-me-your-work の Cross-model review） | 飛ばし、検証役が判定の前に記録を読む                                                                                 | Gemini の席はセッションのモデルになり、別の会社のモデルを起こせない（読み替えの文書） |
| 設計が割れたら `interrogate`、形が複数あれば `arena`                            | 飛ばす。設計の段で形を2つ描いて1つ選ぶ（`architect` の決まり）だけにする                                             | どちらも別の会社のモデルの席を要する                                                  |
| 役ごとのモデルは `pstack-models` の規則で決める                                 | 規則のファイルを書かず、ワークフロースクリプトに持つ。全役 opus xhigh、`fable` は opus が同じ依頼で2回落ちたときだけ | 2026-12-02 の利用者の決定                                                             |
| 返答は unslop で短く、形づくった原則の名前を挙げる                              | 完了の報告は tsukumo のレポートの記法と日本語で書く。原則の名前は委譲先の報告にとどめる                              | レポートの記法と言語が先（`report` の契約）                                           |
| 1件ごとの振り返り（reflect など）                                               | 走らせない。週ごとの振り返り（`retrospect_due`）は残す                                                               | 2026-12-02 の利用者の決定                                                             |
| Cursor Automations・Bugbot・クラウドエージェントの段                            | 飛ばす                                                                                                               | 読み替えの文書「Cursor-only features」                                                |

### 後段の切り方

| 順  | 作業                                                                                                             | 作業先          | 難しさ |
| --- | ---------------------------------------------------------------------------------------------------------------- | --------------- | ------ |
| 1   | `flow` に値 `pstack` を足し、`tw plan-phases` が段の並びの表を返す                                               | tsukumo-plugins | sonnet |
| 1   | ワークフロースクリプト `pstack-flow` を書く（段の並び・種類の表・依頼文・検証と直しの輪・`pstackRoot` の検査）   | tsukumo-plugins | opus   |
| 1   | `claim` の出来事に `flow` を残し、`tw metrics` に `--flow` を足し、journal のラベル `設計`・`検証 <n>` を写す    | tsukumo-plugins | sonnet |
| 2   | `/next-task` の手順5を `flow` で分け、`pstack-flow.md`（置き場の解き方・起こし方・止まったとき・送り出し）を書く | tsukumo-plugins | sonnet |
| 3   | `vendor/tsukumo-plugins` を上げ、`flow` を `pstack` に切り替える                                                 | tsukumo         | haiku  |

順1の3件は並べて進められる。

## 採らなかった案

- **今の `task-flow` に分岐を足して pstack 流も走らせる**: `flow=script` の振る舞いに手が入り、戻したときに今の流れのままである保証が崩れる。ADR 0045 の「ワークフロースクリプトを流れごとに分けない」は今の流れの中の分岐の話で、流儀ごと替えて並べて比べる今回には当たらない
- **pstack 流でも受け入れと振り返りを残す**: 比べたいのは pstack の流儀そのもので、今の関門を重ねると差が見えない。振り返りは利用者の決定で外す

## 未決

- ワークフロースクリプトの `agent()` が `agentType: "pstack:poteto-agent"` で起こせるか、起こした agent に `mcp__tsukumo__phase_result` が見えるか。ワークフロースクリプトを書く段の最初に確かめ、起こせなければ止めてこの ADR に戻る
- `poteto-agent` は `Agent` を持つので、実装の agent がさらに agent を起こしうる。入れ子の agent の所要は journal に出ないので、件数が出たら所要の比べ方に添える
