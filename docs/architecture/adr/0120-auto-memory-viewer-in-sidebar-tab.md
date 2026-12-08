# Claude Code の自動の記憶を右の列の「記憶」のタブで閲覧だけにし、本文込みの写しを入力の無い手続き1本で引く（2026-12-09）

ステータス: 採用

**Claude Code が自分で書く自動の記憶（索引の `MEMORY.md` と、同じディレクトリの `.md`）を、tsukumo の画面で閲覧だけできるようにする。配置先は右の列（サイドバー）の頭のタブで、仕事中は「タスク・地図・記憶」を並べる。記憶のタブはタスクと同じく概要と「一覧を見る」の2段で、行を押した本文はタスクのサイドシートと同じ配置先に、「一覧を見る」はタスクの一覧モードと同じ形のモーダルに開く。保存先は cwd から組み立てず、コンテキストの内訳の `AutoMem` の行（`MEMORY.md` の絶対パス）の親にする。読む手続きは入力を持たない `autoMemory.read` 1本で、本文込みの写しを返す。記憶の本文は会話と同じ扱いにし、127.0.0.1 のビューにだけ出して tsukumo の側に書き出さない。編集・削除と、`memory_recall` の知らせを流れに出すことは範囲外。**

この ADR は、ADR 0082 論点 7 のうち「地図が無いときはタブの列を出さない」を置き換える（仕事中は常に出す。雑談中は出さないまま）。サイドシートの配置と操作の型（ADR 0061 論点 2）と、一覧モードの形は変えない。見本は `docs/history/mockup/work-memory-2026-12-09/compare.html` の案E で、場面は同じディレクトリの `chosen-scene.html`。狭い画面だけは見本と違う形に決めた（論点 1）。それ以外で記述と見本が食い違ったら見本を優先する。

## 課題

- Claude Projects のベータ版（2026-09-17 公開）は、Project settings > Memory で共有の記憶（索引の `MEMORY.md` と各ファイル）を閲覧・編集・削除できる。tsukumo は Claude Code を SDK で起こし、自動の記憶を毎ターン読み込ませているが、利用者がその中身を tsukumo の画面で読む手段が無い
- 今の画面で記憶に触れるのは、トークンの画面の「メモリファイル」の表（`src/browser/components/page/token-usage/components/context-usage-card/context-usage-card.tsx`）だけで、ファイルの名前とトークン数しか出さない
- 内訳の写し（`src/server/session-driver/adapter/sdk/sdk-context-usage.ts`）は、SDK の `memoryFiles` の `path` を `name` に、`type` を `source` に写す（`ContextUsageItem`。`src/shared/usage/context-usage.ts`）。中身は読まない
- orca の作業ツリーの cwd と記憶の保存先のディレクトリ名は一致しないので、cwd から保存先を組み立てると外れる（下の前提の裏取り）

## 前提の裏取り

| 前提                     | 結果                                                                                                                                                                                                | 確かめた場所・コマンド                                                                                                                                                                                                                                                                                          |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 自動の記憶の行の種類の語 | `"AutoMem"`（ほかに `Project`・`Local` など。`TeamMem` の語も CLI にある）                                                                                                                          | `strings -n 6 node_modules/.pnpm/@anthropic-ai+claude-agent-sdk-darwin-arm64@0.3.332/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude \| grep -F 'AutoMem'` に `t.type==="AutoMem"` の分岐がある。SDK の型 `memoryFiles: { path; type: string; tokens }[]`（`sdk.d.ts` 4399 行）は語を列挙しない |
| 保存先と cwd の対応      | 保存先は主の作業ツリーのパスを変換した名前で、orca の作業ツリーの cwd を変換した名前とは一致しない                                                                                                  | `ls ~/.claude/projects/`: 主の作業ツリー（`git worktree list` の先頭。ghq の下のチェックアウト）のパスを変換した名前の `memory` は `.md` が 109 ファイル（`MEMORY.md` を含む）、orca の作業ツリーの cwd を変換した名前の `memory` はディレクトリ自体が無い                                                      |
| 自動の記憶が無効なとき   | `autoMemoryEnabled: false` で Claude は自動の記憶のディレクトリを読みも書きもしない（型の説明）。読み込まないので `memoryFiles` に `AutoMem` の行は出ない、は型の説明からの推論で、実測はしていない | `sdk.d.ts` 10165 行の `autoMemoryEnabled?: boolean` の説明「When false, Claude will not read from or write to the auto-memory directory.」。同じ箇所の `autoMemoryDirectory` の説明は、既定を `~/.claude/projects/<sanitized-cwd>/memory/` とする                                                               |

補足（設計で使った事実）:

- `SDKMemoryRecallMessage`（`sdk.d.ts` 6001 行）は `subtype: 'memory_recall'`・`mode: 'select' | 'synthesize'` を持つ。`memories[].path` は絶対パスか `<synthesis:DIR>`、`scope` は `personal`・`team`・`organization`、`content` は select のファイルでは省かれる。`src/` はこの知らせを扱っていない
- fake driver（`src/server/session-driver/adapter/fake/fake-fixed-reply.ts`）の `AutoMem` の行の名前は相対の `MEMORY.md` で、そのまま親を取ると `.`（cwd）になる
- 自動の記憶の頭（front matter）は `name`・`description`・`metadata:`（下に `type`・`node_type`・`originSessionId`・`modified`）。主の作業ツリーの保存先の 109 ファイルで数えた形で、古い2件は `metadata` の下が `type` だけ。`type` の語は CLI に `["user","feedback","project","reference"]` の並びがある（`strings -n 8 <claude の実行ファイル> | grep -o` で2件）。YAML の読み手は依存に無い
- 量（`find ~/.claude/projects/*/memory -maxdepth 1 -name '*.md' -type f` を数えた）: 空でない保存先は7か所、最大は 109 ファイル・303,973 バイト（1ファイルの最大 32,122 バイト）。残り6か所は 734〜10,176 バイト（ADR を書く直前に打ち直した値。設計の時点の数えでは5か所だった）

## 利用者が決めたこと（2026-12-08〜09）

- 範囲は閲覧だけにする。編集・削除は Claude Code が書く記憶なので入れない（2026-12-08）
- 見本の案A（トークンの画面の行から右のシート）と案B（帯に新しい画面「記憶」）は、仕事の中の出来事なので左右の列がよい、として退けた
- 案C（左の列のタブ、本文はメインビュー）と案D（右の列のタブ、列の中で読む）は、タスクと同じ出し方で統一感を重視する、として退け、案E を採った。右の列に「タスク・地図・記憶」の3つのタブを並べ、記憶もタスクと同じく概要と一覧の画面を持つ形

下の論点 2〜4、データの形、狭い画面の写し方は、書き手が物差し「状態の持ち主が1つか」「ブラウザからディレクトリの外を指す入力が無いか」「同じ情報を2か所に出さないか」で決めた。

## 決めたこと

### 用語

- **自動の記憶**（`autoMemory`）: Claude Code が自分で書く記憶。索引の `MEMORY.md` と、同じディレクトリの `.md`。画面のタブの字は「記憶」
- **記憶の概要**: 記憶のタブの中身。探す欄・最近の更新・種類ごとの件数・索引に無いファイルの畳み・「一覧を見る」
- **記憶の面**（`AutoMemorySheet`）: サイドシートの配置先に開く、記憶1件の本文
- **記憶の一覧モード**: 記憶の概要の「一覧を見る」で開く、記憶の全件を見渡すモーダル。タスクの一覧モードと同じ形
- 避ける言い方: 作業記憶（会話のアーカイブの `recent`。`docs/glossary/conversation-archive.md`）、作業の記憶（この設計の課題の題が使った仮の名。「作業記憶」と紛れる）、メモリ（コンテキストの内訳の「メモリファイル」は `CLAUDE.md` なども含む別の範囲）、覚えたこと（`personaMemory`。`docs/glossary/memory.md`）

用語集への登録は、その語の英語識別子が `src/` に入る後段の段で、同じ段のコードより先に行う（英語識別子（予定）を経由しない。用語集の規約のテストは、確定の識別子が `src/` に当たることを求める）。サイドシートの持ち主は後段 1、自動の記憶は後段 2、記憶の面と記憶の概要は後段 3、記憶の一覧モードは後段 4（下の「この ADR が改めるもの」）。自動の記憶を登録する後段 2 では、覚えたこと（`personaMemory`）の避ける言い方の「記憶」に「画面のタブの「記憶」は自動の記憶を指す」と注を足し、2つの語の境目を用語集の側でも示す。

### データの形

共有の型は `src/shared/auto-memory/` に置き、zod のスキーマから導く。

```ts
type AutoMemoryType =
  | { readonly kind: "known"; readonly value: "user" | "feedback" | "project" | "reference" }
  | { readonly kind: "other"; readonly raw: string }
  | { readonly kind: "none" }

type AutoMemoryEntry = {
  /** ディレクトリ直下の名前（例 `validate-on-submit.md`）。行・面・モーダルの鍵 */
  readonly fileName: string
  /** 頭の `name`。無ければ fileName から `.md` を外したもの */
  readonly title: string
  readonly description?: string
  /** 頭の `type`、無ければ `metadata.type` */
  readonly type: AutoMemoryType
  /** ファイルの mtime */
  readonly updatedAtEpochMilliseconds: number
  /** `MEMORY.md` が名指すか */
  readonly indexed: boolean
  /** 頭を外した Markdown */
  readonly body: string
}

type AutoMemoryReport =
  /** 内訳がまだ取れない（起動中・起こし直し中・読めなかった）。待って取り直す */
  | { readonly kind: "unavailable" }
  /** 内訳に AutoMem の行が無い（自動の記憶が無効・読み込まれていない） */
  | { readonly kind: "not-loaded" }
  /** entries は表示の順。索引が名指す順 → 索引に無いファイルを更新の新しい順（同時刻は名前順）。空なら「まだ記憶は無い」 */
  | {
      readonly kind: "ready"
      readonly directory: string
      readonly entries: readonly AutoMemoryEntry[]
    }
```

- **手続き**: `/rpc` の `autoMemory.read`（入力なし、`oc.output(autoMemoryReportSchema)`）。契約は `src/shared/contract/` に置き、`rpcContract`（`src/shared/rpc.ts`）に足す
- **サーバ**: 新しい機能 `src/server/auto-memory/`
  - core（純粋）: `autoMemoryDirectoryOf(report)` は内訳から `unknown | not-loaded | found{directory}` を返す。found は `source` が `AutoMem` の行の `name` が絶対パスで、名前が `MEMORY.md` のときだけ。`indexedFileNamesOf(indexText)` は `](<名前>.md)` のうち `/` を含まない名前を初出の順で返す。`autoMemoryEntryOf(fileName, text, mtime, indexed)` は頭の行を読む小さな読み手で、読めなければ title は fileName 由来・type は none。並べる関数も core に置く
  - adapter: `readdir` → `lstat` で、通常のファイルかつ `.md` かつ `MEMORY.md` 以外だけを読む（シンボリックリンクと下のディレクトリは読まない）。ディレクトリが無ければ ready・空。ほかの失敗は `unavailable` にし、診断の足跡は決まった語だけにする（パス・中身・`error.message` を入れない）。読む途中で消えたファイルは飛ばす
  - ポート: `readContextUsage`（今の `SessionManager.readContextUsage` を配線が渡す）。保存先は cwd から組み立てず、毎回この内訳から決める（サーバは状態を持たない）。駆動の休止中も、最後に取れた内訳（`src/server/session-driver/core/hibernation.ts`）から決まる
  - `"AutoMem"` の語は `src/shared/usage/context-usage.ts` に定数1つで置き、core と fake driver が同じ定数を使う
- **ブラウザ**: 新しい機能 `src/browser/features/auto-memory/`。引くのは `useQuery` 1本（鍵は `rpc.autoMemory.read` の鍵に `finishedTurnCount` を足したもの、`staleTime: 0`、`placeholderData: keepPreviousData`）。概要・記憶の面・記憶の一覧モードは同じ写しを `fileName` で引く。記憶のタブ・記憶の面・記憶の一覧モードのどれかが付いているときだけ引く（記憶のタブは選んでいないあいだ外す。地図のタブと同じ）

状態の持ち主:

| 状態                 | 持ち主                                          | 形                                                                                          |
| -------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 記憶の写し           | TanStack Query の1つの鍵                        | `AutoMemoryReport`                                                                          |
| 選んだ右の列のタブ   | `useArchitectureMapSelection.sidebarTab` のまま | `"tasks" \| "map" \| "memory"`                                                              |
| 出すタブの並び       | `WorkBody` が毎回導く（持たない）               | タスク（`.beads` があれば）・地図（今の条件）・記憶（常に）。選んだタブが並びに無ければ先頭 |
| サイドシートの面     | `useSideSheet`（`useTaskSheet` を改名）         | `closed \| task{id, previousId?} \| sort \| memory{fileName, previousFileName?}`            |
| 前後の移り先         | `useSideSheet.order`                            | 面の種類ごと（`{ task: string[]; memory: string[] }`）                                      |
| 「一覧を見る」の頼み | `useAutoMemoryBoardRequest`（新）               | `useTaskBoardRequest` と同じ形。`focus` は `first \| entry{fileName}`                       |

- `sidebarTab` を地図の店（`src/browser/features/architecture-map/architecture-map-selection.ts`）に残すのは、「地図のタブを開いていないあいだに指された回数」（`unseenPointCount`）を数える不変条件が、同じ `set` の中でタブを読むから。タブだけ別の店へ移すと、1つの不変条件が2つの店にまたがる
- サイドシートの面を1つの合併型にするのは、配置先が1つ（会話の画面の `layout-sheet`）だから。記憶の面を別の店に持つと、「タスクの面と記憶の面が同時に開いている」状態を表せてしまい、開くたびに相手を閉じる同期が要る
- `order` を面の種類ごとに分けるのは、地図・記憶のタブのあいだも隠して付けたままのタスクの区画が `setOrder` で書き続けるから（`src/browser/features/task-board/use-task-list-model.ts`）。1本の並びだと、隠したタスクの区画と記憶の概要が同じ並びを書き合う

### 論点 1: 配置先 — 右の列の頭のタブ「タスク・地図・記憶」

**採る: 案E（利用者の決定）。右の列の頭のタブを、仕事中は「タスク・地図・記憶」にする。記憶のタブは概要で、行を押すとサイドシートの配置先に記憶の面が開き、「一覧を見る」は一覧モードと同じ形のモーダルを開く。トークンの画面の「メモリファイル」の表は名前とトークン数のままにし、記憶のタブへのリンクも置かない。**

- 概要は、探す欄・最近の更新3件・種類ごとの件数・索引に無いファイルの畳み・「一覧を見る」
- 記憶の面の前後の移り先・閉じ方・本文の中の `.md` へのリンクで移る・戻るは、タスクの面と同じ型（ADR 0061 論点 2）。本文はタスクの本文と同じ Markdown の描き手（遅延の読み込み・サニタイズ。ADR 0027）で描く
- 記憶の一覧モードは、探す欄・種類と「索引に無い」の絞り込み・表・本文・キーの案内を持つ。閲覧だけなので「頼む」の口は無い。開き方・閉じたときのフォーカスの戻し方は `useTaskBoardRequest`（`src/browser/stores/task-board-request.ts`）と同じにする
- **タブの列は仕事中なら常に出す**（記憶のタブはいつもあるので）。並びは、タスク（`.beads` があるとき）・地図（今の条件。地図が読めるか、読めない理由があるとき）・記憶（常に）。雑談中は今のまま（タブなし）
- 地図のタブから離れたときは、行き先がタスクでも記憶でも、地図の閲覧の基準（`useMarkMapViewed`）を進める。今の `WorkBody`（`src/browser/components/frame/sidebar/sidebar.tsx`）は「地図 → タスク」のときだけ進める
- トークンの画面との関係: あちらは費用、こちらは中身で、見る情報が違う。入口を2か所にしない
- **狭い画面（760px 以下）**: 引き出しのタブを、仕事中だけ「やり取り・タスク・記憶・使用量」にする（今は `TAB_LABELS`。`src/browser/components/frame/screen-nav/hooks/use-screen-nav.ts`）。サイドシートは出さず、行を押すと記憶の一覧モード（狭い幅は本文だけ）がその1件を選んだ状態で開く。タスクの写し方（サイドバーのタブ → 引き出しのタブ、サイドシートは出さない。`docs/architecture/screen-design/narrow-screen.md` の部品の行き先）と同じ。タブの中にタブを重ねない
  - 見本の `e-narrow.png` は、引き出しになる前の狭い画面の枠（「メインビュー・サイドバー」の帯）で描いてあり、そのまま写せない。見本と違うのはこの1点で、配置先の決まりを今の枠に写した

### 論点 2: 読み取りの経路

**採る: 保存先は cwd から組み立てず、内訳の `AutoMem` の行（`MEMORY.md` の絶対パス）の親にする。並びは、索引が名指す順 → 索引に無いファイル（更新の新しい順）。**

- 索引が名指すのにディレクトリに無いファイルは出さない
- `AutoMem` の行が無い（`not-loaded`）: 「このセッションでは自動の記憶が読み込まれていない」
- ディレクトリが無い・空（`ready` で entries が空）: 「まだ記憶は無い」
- 内訳がまだ取れない（`unavailable`）: 骨組みを出し、ターンが終わるたびに引き直す
- `AutoMem` の行の名前が絶対パスでない・`MEMORY.md` でないときは `not-loaded` に畳む。fake driver の相対の `MEMORY.md` から cwd の `.md` を読まないため

### 論点 3: 読む手続き

**採る: コンテキストの使用量の手続き（`contextUsage.report`）には載せず、閲覧の手続き `autoMemory.read` を1本足す。入力を持たないので、ブラウザからパスも名前も受け取らない。サーバは `MEMORY.md` の親の直下にある通常のファイルの `.md` だけを読む。**

- 使用量の手続きに載せると、運ぶ相手と量が違うのに、使用量の札が引くたびに記憶を読ませることになる
- ディレクトリの外を読ませない仕組みは、外を指す入力がそもそも無いこと。読む先は SDK の `AutoMem` の行と `readdir` の結果だけで、シンボリックリンクと下のディレクトリは `lstat` で外す
- 本文込みの一括の写し（案A）と、一覧と1件の2手続き（案B）を比べて案A を採った。比較は下の表

| 観点                               | 案A 一括の写し（採る）                                                               | 案B 一覧と1件                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| 手続き                             | `autoMemory.read` 1本。本文込み                                                      | `autoMemory.list`（頭だけ）と `autoMemory.file({ fileName })`                                     |
| ブラウザから届くもの               | 無い                                                                                 | ファイル名。サーバは一覧から作った名前→パスの表で引き、無い名前は断る                             |
| ディレクトリの外を読ませない仕組み | 外を指す入力が無い。読む先は SDK の `AutoMem` の行と `readdir` の結果だけ            | 名前の照合（境界の検査）が要る                                                                    |
| ブラウザの状態                     | 写し1つ。概要・面・モーダルは引くだけ                                                | 一覧と本文の2種のキャッシュ。面に読み込み中の段が要り、一覧のあとに消えたファイルの「無い」も要る |
| 一覧モードで ↑↓                    | 本文がすぐ出る                                                                       | 1行ごとに取りに行く                                                                               |
| 運ぶ量                             | 記憶の全量（手元の最大 303,973 バイト）を、付いているあいだターンごとに 127.0.0.1 で | 頭だけと、読んだ1件                                                                               |
| 今の作りとの揃い                   | タスクの要約（本文ごと届き、ID で引く。`TaskSummaryItem.body`）と同じ                | 前例なし                                                                                          |

案A は状態の持ち主が1つ（写し）で、読む口が1つで、呼ぶ側が知ることが最も少ない（名前を渡さないので、パスの検査そのものが要らない）。案B の利点は運ぶ量だけで、手元の最大 303,973 バイトを 127.0.0.1 で運ぶ費用は小さい（推定。運ぶ時間は測っていない）。

### 論点 4: `memory_recall` の知らせ

**採る: この設計に含めず、別の作業にする。**

- 思い出した記憶を流れに出すかは、会話の流れの配置の判断になる
- `synthesize` の `content` は記憶の本文なので、セッションのイベントに載せるなら、会話のアーカイブ・記録の門（`src/server/session/core/event/session-event-record.ts`）を通る経路の検討が要る

### 会話内容の扱い

記憶の本文は会話と同じ扱いにする（`docs/coding-standards/conversation-content.md`「会話内容の扱い」）。

- 読んでメモリ上のビューを組み直し、127.0.0.1 のビューにだけ出す。tsukumo の側には書き出さない（正典を読んでメモリ上のビューを組み直すのは複製に当たらない、の範囲）
- 押し出しの状態（`SessionState`）・フレーム・会話のアーカイブ・使用量の記録・診断ログには入れず、`/rpc` で引くだけにする
- 診断の足跡は決まった語だけ（パス・中身・`error.message` を入れない）
- テストと疑似セッションの記憶は、手で書いた架空の中身にする。手元の `~/.claude/projects/` の記憶をフィクスチャに使わない

### 後段の切り方

| 順  | 作業                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 器を整える: 用語集のサイドシートの英語識別子と定義。サイドシートの持ち主の改名（`useTaskSheet` → `useSideSheet`、`open` → `task`、`order` を面の種類ごと）。振る舞いは変えない                                                                                            |
| 2   | 読む口: 共有の型と契約、`src/server/auto-memory/`（core の純粋関数と単体テスト・adapter・手続き）、配線、機能の表（`scripts/shared/feature-registry.ts`・`docs/architecture/server-feature.md`）。fake driver の `AutoMem` の行を架空の記憶のディレクトリの絶対パスにする |
| 3   | 右の列のタブ・概要・記憶の面: `sidebarTab` に `memory`、タブの並びの導出、記憶の概要、記憶の面。目視                                                                                                                                                                      |
| 4   | 記憶の一覧モードと狭い画面: 一覧モードの頭・絞り込みの帯・キーの案内を `components/ui/` へ移して両方で使い、狭い画面の引き出しに「記憶」のタブ。目視は 1400×900 と 390×844                                                                                                |
| 5   | E2E と表示の正典: 利用者に見える流れ1本（タブを開く → 行を押す → 本文 → 一覧を見る）、`scripts/dev/lib/e2e-watch.ts` の行、`docs/architecture/display/sidebar.md`                                                                                                         |

順に1つずつ進める（順 4 は順 3 の記憶の面と写しの引き方を使い、順 5 の E2E は順 4 の一覧モードまで通す）。`memory_recall` を流れに出すかの設計は別の作業にする（論点 4）。

## 採らなかった案

| 案                                                                                | 採らない理由                                                                                                                            |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 見本の案A: トークンの画面の「メモリファイル」の行から、右のシートで開く           | 利用者の決定。記憶は仕事の中の出来事なので、左右の列に置く                                                                              |
| 見本の案B: 帯に新しい画面「記憶」を置く                                           | 利用者の決定。案A と同じ理由                                                                                                            |
| 見本の案C: 左の列のタブに「記憶」を足し、本文はメインビューに開く                 | 利用者の決定。タスクと同じ出し方で統一感を重視する                                                                                      |
| 見本の案D: 右の列のタブに「記憶」を足し、列の中で読む                             | 利用者の決定。案C と同じ理由                                                                                                            |
| 読む手続きを一覧と1件の2本にする（論点 3 の案B）                                  | ブラウザから名前を受けるので境界の検査が要り、ブラウザに2種のキャッシュと読み込み中の段が要る。利点は運ぶ量だけで、127.0.0.1 では小さい |
| コンテキストの使用量の手続きに記憶を載せる                                        | 論点 3。使用量の札が引くたびに記憶を読ませることになる                                                                                  |
| 保存先を cwd から組み立てる                                                       | orca の作業ツリーでは外れる（前提の裏取り）                                                                                             |
| トークンの画面の「メモリファイル」の `AutoMem` の行から記憶のタブへのリンクを置く | 費用と中身で見る情報が違い、入口が2か所になる                                                                                           |
| 記憶の面を別の店に持つ                                                            | 配置先が1つなのに、タスクの面と記憶の面が同時に開いている状態を表せてしまう                                                             |
| 選んだタブを地図の店から別の店へ移す                                              | 指された回数を数える不変条件が2つの店にまたがる                                                                                         |
| 狭い画面で、見本どおり引き出しのタブの中に「タスク・地図・記憶」のタブを重ねる    | 見本は引き出しになる前の枠で描いてある。今の決まり（サイドバーのタブを引き出しのタブへ写す）に合わせ、タブの中にタブを重ねない          |
| 一覧モードの頭・絞り込みの帯・キーの案内を、記憶の機能へ写す                      | 同じ器が2か所になる。`components/ui/` へ移して両方で使う                                                                                |
| `memory_recall` の知らせをこの設計で流れに出す                                    | 論点 4。流れの配置の判断と、記憶の本文をイベントに載せる経路の検討が別に要る                                                            |

## 既存の ADR との関係

- ADR 0082 論点 7: 一部を置き換える。「地図が無いときと雑談のあいだはタブの列を出さず」のうち、地図が無いときの条件を「仕事中は常に出す」に替える。雑談のあいだは今のまま出さない。地図のタブの中身・指された回数の点・広げた地図は変えない
- ADR 0061 論点 2: 食い違いなし。サイドシートの配置先と操作の型は変えず、面の持ち主（`useTaskSheet`。`stores/task-sheet.ts`）を `useSideSheet` に改名して記憶の面を足す
- ADR 0058: ADR 0082 が加えた「サイドバーにタブの列を足す」例外の条件を広げる（地図が読めるとき → 仕事中は常に）。サイドバーのほかの要素とマークは変えない

## 残る課題と再検討の条件

- `autoMemoryEnabled: false` のとき `AutoMem` の行が出ないのは型の説明からの推論で、実測していない。出たら、`not-loaded` の判定に設定の値を足すかを決め直す
- 運ぶ量は推定で、運ぶ時間は測っていない。量が効いてきたら、一覧と1件の手続きを足す前に、記憶のタブ・面・一覧モードが付いていないときに引いていないかを先に見る
- `team`・`organization` の記憶（`TeamMem` の語）は範囲外。tsukumo の会話で読み込まれるようになったら、配置先と読む範囲を決め直す
- 編集・削除を入れるなら、Claude Code が書く記憶への書き込みになるので、会話内容の扱いと合わせて新しい決定が要る

## この ADR が改めるもの

| 文書・コード                                                                | 改め方       | 何を                                                                                                                                      | 段       |
| --------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `docs/architecture/adr/0082-architecture-map-contract.md`                   | 一部置き換え | 論点 7 の「地図が無いときはタブの列を出さない」                                                                                           | この ADR |
| `docs/architecture/screen-design/layout.md`                                 | 追加         | 13.4 にサイドバーの頭のタブの並び                                                                                                         | この ADR |
| `docs/architecture/screen-design/narrow-screen.md`                          | 追加         | 部品の行き先の表に、記憶のタブの行き先                                                                                                    | この ADR |
| `docs/glossary/view.md`                                                     | 修正         | サイドシートの英語識別子 `TaskSheet`（`useTaskSheet`）→ 面の持ち主は `useSideSheet`、タスクの面は `TaskSheet` のまま。定義に「記憶の1件」 | 1        |
| `docs/glossary/`                                                            | 追加         | 自動の記憶（段 2）・記憶の面と記憶の概要（段 3）・記憶の一覧モード（段 4）                                                                | 2〜4     |
| `stores/task-sheet.ts`（ブラウザ）                                          | 置き換え     | `useTaskSheet` → `useSideSheet`、面の `open` → `task`、`order` を面の種類ごと                                                             | 1        |
| `src/shared/usage/context-usage.ts`                                         | 追加         | `AutoMem` の語の定数                                                                                                                      | 2        |
| `src/server/session-driver/adapter/fake/fake-fixed-reply.ts`                | 修正         | `AutoMem` の行を、架空の記憶のディレクトリの絶対パスにする                                                                                | 2        |
| `scripts/shared/feature-registry.ts`・`docs/architecture/server-feature.md` | 追加         | サーバとブラウザの機能 `auto-memory`                                                                                                      | 2・3     |
| `src/browser/components/frame/sidebar/sidebar.tsx`                          | 修正         | タブの並びの導出・記憶のタブ・地図から離れたときの基準                                                                                    | 3        |
| `src/browser/components/frame/screen-nav/hooks/use-screen-nav.ts`           | 修正         | 引き出しの「記憶」のタブ                                                                                                                  | 4        |
| `docs/architecture/display/sidebar.md`                                      | 合わせる     | 記憶のタブ・概要・面・一覧モードの表示                                                                                                    | 5        |
| `scripts/dev/lib/e2e-watch.ts`                                              | 追加         | 記憶の E2E の行                                                                                                                           | 5        |
