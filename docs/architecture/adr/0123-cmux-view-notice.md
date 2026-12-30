# cmux のホストでは、隠れている会話のタブに答え待ち・失敗・完了・止めたを `cmux notify` で知らせる（2026-12-09）

ステータス: 置き換え済み（→ 0197）

> 置き換えられた: タブの知らせは `docs/architecture/adr/0197-drop-cmux-from-host.md` で外し、知らせるのはタブの題の印だけになった。論点 7（隠れているあいだもターンの終わりをすぐ渡す）は引き継ぐ。

**cmux のホストのときだけ、会話の画面のタブが隠れているあいだに最新のやり取りが答え待ち・失敗・完了・止めたへ変わったら、そのタブ（cmux の surface）へ `cmux notify` で知らせ、タブが表に戻ったら `cmux notify --clear` で外す。この知らせを「タブの知らせ」（`viewNotice`）と呼ぶ。知らせるかと事象はページが決め（タブの題の印と同じ入力から導く）、サーバがホストのポートの任意の操作 `noticeView` で取り次ぐ。文面は事象ごとの固定の語（答え待ち・失敗・完了・止めた）と作業ツリー名だけで、会話の中身を載せない。答え待ちと失敗は macOS のバナーを出し、完了と止めたはバナーを出さず cmux の通知パネル・サイドバーのバッジ・ペインのリングにだけ残す。歯車に設定を置かず既定で有効。Orca と既定のブラウザには知らせを足さず、タブの題の印のままにする。前提の手直しとして、ページが隠れているあいだもターンの終わり（`turn-finished`・`turn-resumed`・`session-ended`）をすぐ渡す。**

この ADR は、`docs/architecture/screen-design/notice-and-failure.md`「タブの題の印」の「通知と音は出さない」と、`docs/architecture/screen-design/setting-place.md`「13.6 設定の配置先」の「通知は Orca の機能に任せる」を、cmux のホストについて改める。ADR 0059・ADR 0062 が後回しにした「背面のときの通知と音」のうち、通知の側を cmux について解く（下の「既存の ADR との関係」）。

## 何が困っていたか

- 離れているあいだに答え待ち・失敗・完了を知る手段が、タブの題の頭の印（`tabTitleMarkOf`）しか無い。印はタブの列を見に行かないと目に入らず、cmux で別のワークスペースを見ているあいだは、そのタブの列も見えない
- 「通知は Orca の機能に任せる」の前提が、cmux と既定のブラウザのホストでは成り立たない。ホストは Orca・cmux・既定のブラウザの3つ（`docs/requirements/purpose-and-scope.md`「2.2 対象外とすること」）で、利用者はいま cmux を主に使う（ADR 0098）
- cmux は自分の中で起こした Claude Code の答え待ちを知らせる連携を持つが、tsukumo が起こす claude はその経路を通らない（下の「前提の裏取り」）
- ページが隠れているあいだはターンの終わりのイベントが渡らないので、隠れているあいだに終わっても題の ✓・‖・✕ が付かない（コードからの推定。下の論点 7）

2026-11-14 に、ページがブラウザの通知と鈴を鳴らし、歯車の「知らせ」の群で切り替える形を一度入れたが、2026-11-15 の画面ごとの revert（`e938a45c7`）で一緒に消えた。知らせの形そのものを比べて外したのではない。

## 利用者が決めたこと（2026-12-08〜09）

次の項は蒸し返さない。

- 「通知は Orca の機能に任せる」「通知と音は出さない」の決定を、cmux と既定のブラウザのホストについて見直す（2026-12-08）
- 対象は cmux に絞る。Orca は前提でなくなったので測らず、知らせも足さない。既定のブラウザは今のまま（タブの題の印のみ）。利用者の言葉は「orca 前提じゃなくなったから、今は cmux で対応できればそれでいい」（2026-12-09）
- 手段は、tsukumo のサーバが、自分の開いたブラウザのタブの surface へ `cmux notify --surface <ref>` を打つ形。ページが隠れているときだけ知らせ、表に戻ったら `--clear`。文面は固定の語と作業ツリー名だけで会話の中身を載せない。cmux ホストのときだけ。歯車に置かず既定で有効（2026-12-09。メインの出した案がそのまま選ばれた）
- バナーは、答え待ちと失敗が `--desktop true`、完了が `--desktop false`（2026-12-09）

## 前提の裏取り

| 前提                                        | 結果                                                                                                                                                                                                                                      | 確かめた場所                                                                                     |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| tsukumo の claude の起こし方                | SDK 同梱の実行ファイル（`claude-agent-sdk-darwin-arm64` の下の `claude`）を起こし、PATH の `claude` を使わない                                                                                                                            | 動いている tsukumo の子プロセスの `ps`。`src/server` に `pathToClaudeCodeExecutable` の指定が0件 |
| cmux の Claude 連携の作り                   | PATH の shim（`~/.cmuxterm/cmux-cli-shims/<surface>/claude`）が `cmux-claude-wrapper` を通し、`--settings` でフックを差し込む                                                                                                             | cmux の中のシェルの PATH と shim の中身                                                          |
| tsukumo のやり取りで cmux の知らせが出るか  | 出ない。tsukumo で十数件のタスクを終えた日の `cmux list-notifications` は `No notifications`                                                                                                                                              | 2026-12-09 に cmux の中で打った                                                                  |
| Orca のフックが tsukumo の claude で動くか  | 動かない。フックは `ORCA_AGENT_HOOK_ENDPOINT` と `ORCA_PANE_KEY`（か `ORCA_AGENT_PANE`）が無いと事象を送らず、cmux で起こした tsukumo の子プロセスの環境に `ORCA_` の変数は無い                                                           | `~/.orca/agent-hooks/claude-hook.sh` の `spool_hook_event` の頭の条件と、子プロセスの環境        |
| ページが Notification API を使っているか    | 使っていない（`Notification`・`requestPermission` が `src/browser` に0件）                                                                                                                                                                | `src/browser` の grep                                                                            |
| `cmux notify` の口                          | `--title`・`--subtitle`・`--body`・`--desktop <true\|false>`（既定 true）・`--surface`・`--workspace`・`--clear`。`--desktop false` でも通知パネル・サイドバーのバッジ・ペインのリングに残る。surface の ref はワークスペースの文脈で解く | `cmux notify --help`                                                                             |
| cmux の埋め込みブラウザの `document.hidden` | 選択中でないワークスペースのタブと、ペインで選択中でないタブは `hidden`、表のタブは `visible`                                                                                                                                             | 2026-12-09 に `cmux browser --surface <ref> eval` で測った                                       |
| 隠れたページの JS                           | 止まらない。100ms のタイマーが表で 100ms、裏で 192〜199ms（間引かれるが動く）                                                                                                                                                             | 同じ測り方                                                                                       |
| 隠れているあいだに渡るイベント              | `pending-changed` を含むフレームだけ。`turn-finished` などは表に戻るまで溜める                                                                                                                                                            | `src/browser/stores/session.ts` の `batchByAnimationFrame`                                       |
| やり取りの結果の導出の置き場                | ページにだけある（`turnResultsOf`）。サーバは同じ `SessionState` を持つが、やり取りの結果を導かない                                                                                                                                       | `src/browser/components/page/conversation/domain/turn-result.ts`                                 |
| ホストのポートの形                          | `showView`（結果に `close` と任意の `checkShown`）と `openFile`                                                                                                                                                                           | `src/server/host/core/host.ts`                                                                   |
| cmux のタブの探し方                         | `cmux --json tree --workspace <id>` からオリジンとパスが同じブラウザのタブの ref を全部返す（`findViewSurfaceRefs`）                                                                                                                      | `src/server/host/adapter/` の `cmux-host.ts`                                                     |
| `cmux` を起こしてよい場所                   | `cmux-host.ts` だけ                                                                                                                                                                                                                       | `test/architecture/outside-world.test.ts`                                                        |

## 実測: いま知らせが届くか（論点 1）

2026-12-09 に、利用者の画面と上の裏取りで測った。Orca は利用者の決定で測っていない。

| ホスト         | 事象     | いま届くか                                                  | 確かめた手段                                                                                                                                               |
| -------------- | -------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cmux           | 答え待ち | 届かない。タブの題の「●」だけ                               | `cmux list-notifications`（`No notifications`）、claude の起こし方（PATH の shim を通らない）                                                              |
| cmux           | 失敗     | 届かない。タブの題の「✕」だけ（隠れているあいだは付かない） | 同じ。題の印は `batchByAnimationFrame` が表に戻るまで溜めるので、隠れているあいだは変わらない                                                              |
| cmux           | 完了     | 届かない。タブの題の「✓」も隠れているあいだは付かない       | 同じ                                                                                                                                                       |
| 既定のブラウザ | 答え待ち | タブの題の「●」だけ                                         | Notification API の呼び出しが0件、`tabTitleMarkOf` が題の印だけを出す                                                                                      |
| 既定のブラウザ | 失敗     | タブの題の「✕」だけ（隠れているあいだは付かない）           | 同じ                                                                                                                                                       |
| 既定のブラウザ | 完了     | タブの題の「✓」だけ（隠れているあいだは付かない）           | 同じ                                                                                                                                                       |
| Orca           | 答え待ち | 測らない                                                    | 利用者の決定。仕組みの上では、Orca のターミナルから起こすと `ORCA_PANE_KEY` などが子プロセスに引き継がれ、起動元のペインの知らせとして届く見込み（未確認） |
| Orca           | 失敗     | 測らない                                                    | 同じ                                                                                                                                                       |
| Orca           | 完了     | 測らない                                                    | 同じ                                                                                                                                                       |

「隠れているあいだは付かない」は、コードからの推定（論点 7）。

## 決めたこと

### 用語

- **タブの知らせ**（`viewNotice`）: ページが隠れているあいだに、会話の画面のタブへホストの機能で出す知らせ。答え待ち・失敗・完了・止めたの4つの事象で上げ、タブが表に戻ったら外す。避ける言い方: 通知（OS の通知センターと cmux の通知パネルの語と紛れる）、知らせの行（過去を見ているあいだに札の頭に出す既存の行。`docs/glossary/conversation-phase.md`）
- **知らせの事象**（`NoticeEvent`）: タブの知らせを上げる理由の語。`awaiting-answer`・`failed`・`done`・`stopped`

用語集への登録は、英語識別子が `src/` に入る後段 2 の段で、同じ段のコードより先に行う。

### データの形

ページが事象を決め、サーバが文面を組んでホストへ取り次ぐ（候補の比べ方は下の表）。

```ts
// ページ（browser/domain）
export type NoticeEvent = "awaiting-answer" | "failed" | "done" | "stopped"

/** やり取りの結果ごとの事象。お伺いがあるときはこの表より先に答え待ち。 */
const NOTICE_EVENT_OF_RESULT = {
  working: "none",
  "no-report": "none",
  "awaiting-answer": "awaiting-answer",
  failed: "failed",
  done: "done",
  stopped: "stopped",
} as const satisfies Record<TurnResult, NoticeEvent | "none">

/** 上げる事象。上げないときは none（事象の表と同じ語）。 */
export function viewNoticeOf(
  previous: RoomInput,
  next: RoomInput,
  hidden: boolean,
): NoticeEvent | "none"

// 契約（shared/contract/host.ts。境界で zod）
// hostContract.noticeView の入力
type NoticeViewInput = {
  readonly notice:
    | { readonly kind: "raise"; readonly event: NoticeEvent }
    | { readonly kind: "clear" }
}

// ポート（server/host/core/host.ts）
export type ViewNotice =
  | {
      readonly kind: "raise"
      readonly title: string
      readonly subtitle: string
      readonly urgent: boolean
    }
  | { readonly kind: "clear" }

export type Host = {
  // 今の操作はそのまま
  /** 見せたビューのタブに知らせを上げる・外す。持たないホストには付けない。 */
  readonly noticeView?: (url: string, notice: ViewNotice) => Promise<HostResult>
}
```

`RoomInput` はタブの題の印と同じ入力（`pendingActive` と `newestResult`）。

- **事象の導き方**: `pendingActive` が真なら `awaiting-answer`。そうでなければ上の表で `newestResult` から引く。雑談モードは `newestResult` が `no-report` なので、答え待ちだけになる（タブの題と同じ）
- **上げる条件**（`viewNoticeOf`）: ページが隠れていて、次の事象が none でなく、前の事象と違い、前のやり取りが開いていた（`pendingActive` か `working`）とき。読み込み直後の状態と、見ているあいだに変わった回には上げない（`endedWhileHiddenOf` と同じ考え方）
- **外す条件**: 表に戻った（`visibilitychange` で `document.hidden` が偽）とき、隠れてから1回でも上げていれば `clear` を1回送る。ページに持つのは「上げたか」の真偽1つ
- **サーバの文面の表**（サーバ core。`satisfies Record<NoticeEvent, …>`）: 下の「論点 3」の表。題は事象の語、副題は作業ツリー名（cwd の basename）
- **契約は自由な文字列を運ばない**: ページが送るのは事象の語か `clear` だけ。文面はサーバの表と作業ツリー名で組むので、ページから会話の中身が紛れ込む経路が無い

状態の持ち主:

| 状態         | 持ち主                                                                | 形                                |
| ------------ | --------------------------------------------------------------------- | --------------------------------- |
| 隠れているか | ページの `document.hidden`                                            | 真偽。その場で読む                |
| 前の入力     | 会話の画面の `Dispatch` の ref（描画に使わないので state に置かない） | `pendingActive` と `newestResult` |
| 上げたか     | 会話の画面の `Dispatch` の ref（メモリだけ。保存しない）              | 真偽1つ                           |
| 文面         | サーバ core の表                                                      | 事象 → 語と `urgent`              |
| 作業ツリー名 | サーバの配線（`src/wiring/host.ts`）                                  | 起動時の cwd の basename          |
| 送り先のタブ | 持たない。知らせるたびに `cmux tree` から探す                         | ref の並び                        |

#### 候補と選んだわけ

| 観点                           | A ページが決め、サーバが取り次ぐ（採る）                                     | B サーバが決め、ページは見え方だけ送る                                        |
| ------------------------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 状態の導出                     | ページにある `pendingActive`・`newestResult`（タブの題と同じ入力）           | サーバに `TurnResult` の2本目の導出を書くか、main-view の導出を shared へ移す |
| 隠れているか                   | ページの `document.hidden` をその場で読む                                    | ページが見え方を送り、サーバが接続ごとに持つ                                  |
| 状態機械                       | ページに「上げたか」の真偽1つ                                                | サーバに 見え方 × 事象 × 上げたか                                             |
| 裏のページの JS が止まったとき | 知らせが遅れる（cmux では止まらないと実測）                                  | 止まっても知らせる                                                            |
| 前提の手直し                   | 隠れているあいだもターンの終わりを渡す（✓・‖・✕ が付かない今の不具合も直る） | 要らない                                                                      |
| 足すもの                       | 純粋関数1つ・表2つ・契約1つ・ポートの任意の操作1つ・アダプタの関数1つ        | A に加えて、サーバの状態機械・見え方の契約・導出の移設か複製                  |

隠れているかを知るのはページだけなので、どちらの案もページから送る。A は状態の入力をタブの題と共有でき、題の「●」と「答え待ち」の知らせが別々の導出で食い違わない。B の利点（ページが止まっても知らせる）は、cmux の実測で裏のタブの JS が動いているので今は効かない。そのために導出の2本目かサーバの状態機械を抱えるのは割に合わない。

### 論点 1: 現状 — cmux と既定のブラウザはタブの題の印だけ。Orca は測らない

上の「実測」の表のとおり。cmux でも既定のブラウザでも、答え待ち・失敗・完了は題の印でしか届かず、失敗と完了の印は隠れているあいだに付かない。cmux の Claude 連携は PATH の shim を通る claude だけに効き、tsukumo の claude は SDK 同梱の実行ファイルなので通らない。Orca は利用者の決定で測っていない。

### 論点 2: 手段 — cmux だけ `cmux notify`。既定のブラウザは題の印、Orca は足さない

- **cmux**: サーバが、会話の画面のタブへ `cmux notify` を打つ（論点 6）
- **既定のブラウザ**: タブの題の印のまま。Web の Notification API は使わない
- **Orca**: 知らせを足さない。アダプタに `noticeView` を付けない
- **二重に知らせない**: tsukumo の claude は cmux の Claude 連携を通らないので、cmux 純正の知らせとは経路が分かれていて重ならない。Orca は tsukumo から何も足さないので、Orca が出す知らせ（出るなら）と重ならない

### 論点 3: 事象と条件 — 4つの事象を、隠れているあいだに変わったときだけ上げる

| 事象（`NoticeEvent`） | ページの条件                                                | 題（`--title`） | 副題（`--subtitle`） | バナー（`urgent`。cmux の `--desktop`） |
| --------------------- | ----------------------------------------------------------- | --------------- | -------------------- | --------------------------------------- |
| `awaiting-answer`     | お伺いがある、または `report` の outcome が答え待ちで閉じた | 答え待ち        | 作業ツリー名         | 出す                                    |
| `failed`              | 最新のやり取りが失敗                                        | 失敗            | 作業ツリー名         | 出す                                    |
| `done`                | 最新のやり取りが完了                                        | 完了            | 作業ツリー名         | 出さない                                |
| `stopped`             | 最新のやり取りが止めた（`report` の outcome が stopped）    | 止めた          | 作業ツリー名         | 出さない                                |

- 上げるのは隠れているあいだに変わったときだけ。条件は「データの形」の上げる条件
- 表に戻ったら外す。cmux では `--clear` が名指したタブ宛ての知らせを消す（`cmux notify --help` の `--clear`）
- 隠れているあいだに2回変わったら（答え待ちに答えられず失敗した、など）、変わるたびに上げる。外すのは表に戻った1回
- **止めた**の語と `urgent` 偽は、利用者の決定に無かった隙間を埋めた選択。タブの題が ✓ と ‖ を同列に扱う（どちらも隠れているあいだに終わったときだけ付く）のに合わせた
- **答えを待って閉じたやり取り**（お伺いなし）を「答え待ち」・`urgent` 真にするのも、決定に無かった隙間を埋めた選択。利用者がバナーを選んだ理由「手が要る事象を即座に知れない」に当たる。タブの題はここに「●」を付けない（`roomStatusOf` が none）ので、題と知らせが違うのはこの1つだけ

### 論点 4: 文面と会話内容の扱い — 固定の語と作業ツリー名だけ

文面は、題が事象の固定の語、副題が作業ツリー名で、`--body` は使わない。題に会話の中身を入れないタブの題の決まり（`docs/architecture/screen-design/notice-and-failure.md`「タブの題の印」の「題に会話の中身は入れない」）と同じ線を引く。

- **会話内容の扱いとの関係**: OS の通知センターと cmux の通知パネルは、文面をプロセスの外に残す。残るのは固定の語と作業ツリー名（cwd の basename。歯車のワークフローの面にも出している名前）だけで、SDK のイベントも transcript の中身も含まないので、`docs/coding-standards/conversation-content.md`「会話内容の扱い」の「外部に送らない」「別の場所に複製しない」に当たらない。書き出しの例外を足す決定は要らない
- **紛れ込みを形で防ぐ**: 契約は事象の語の合併か `clear` だけを運び、自由な文字列を持たない。文面の表はサーバ core にあり、ページから文字列を渡す口が無い
- `report` の `title` やセッションの題も載せない。どちらも Claude か利用者が会話の中身から付けた文で、会話内容と同じ扱いにする

### 論点 5: 設定 — 歯車に置かず、cmux のホストなら既定で有効

歯車に知らせの設定を置かない（`docs/architecture/screen-design/setting-place.md` の「歯車に置くのは上の3群と、ワークフローのサーフェスだけ」を保つ）。cmux のホストで動いていれば常に知らせる。ホストの選び方（`TSUKUMO_HOST` と自動の判定。ADR 0098 論点 1）のほかに切り替えの口を足さない。

### 論点 6: 送り先のタブ — 知らせるたびに `cmux tree` から探す

cmux のアダプタは、`findViewSurfaceRefs`（ADR 0098 論点 2）でオリジンとパスが同じブラウザのタブの ref を全部引き、それぞれへ次を打つ。

- 上げる: `cmux notify --workspace <id> --surface <ref> --title <語> --subtitle <作業ツリー名> --desktop <urgent>`
- 外す: `cmux notify --workspace <id> --surface <ref> --clear`

surface の ref はワークスペースの文脈で解かれるので `--workspace` を添える。起動時に開いたタブの ref は覚えない。ADR 0098 論点 2 と同じ理由で、起こし直したとき・`openView` が偽で利用者が手で開いたタブ・開き直したタブにも付けるため。

### 論点 7: 隠れているあいだに渡すイベント — ターンの終わりもすぐ渡す

`batchByAnimationFrame` が隠れているあいだもすぐ渡すイベントを、`pending-changed` に加えて `turn-finished`・`turn-resumed`・`session-ended` にする。ページの状態が隠れているあいだに変わらないと、タブの知らせの上げる条件（変わった時点で隠れている）が成り立たない。

この手直しは、今の main の不具合の根の直しでもある。今は隠れているあいだに完了・止めた・失敗になってもページの状態が変わらず、`endedWhileHiddenOf` は表に戻った時点（`document.hidden` が偽）で評価されるので、✓・‖ が付かない（コードからの推定）。以前は題のためのイベントの表で直していたが、2026-11-15 の revert で消えた。表の行は変えない（`notice-and-failure.md` の題の印の表のとおりに付くようになる）。

### 論点 8: 失敗の扱い — 断るだけで、画面に出さない

`cmux` が無い・拒まれた・応答しないときは、ADR 0098 論点 4 と同じく `HostResult` の `failed` で返す。受け手（手続き）は失敗を返すだけで、画面にも知らせの行にも出さない。知らせは付け足しの手段で、届かなくてもタブの題の印が残る。

### 後段の切り方

1. **隠れているあいだもターンの終わりを渡す**: `src/browser/stores/session.ts` の束ねで `turn-finished`・`turn-resumed`・`session-ended` もすぐ渡す（論点 7）。隠れているあいだの ✓・‖・✕ が題に付く。`tab-title-mark.ts` は変えない
2. **タブの知らせを導いてサーバへ送る**: browser/domain に事象の表と `viewNoticeOf`、`Dispatch` から `host.noticeView` を送る、契約 `hostContract.noticeView`、`src/server/host/core/host-command.ts` の行、ポートの `noticeView?`、サーバ core の文面の表、配線（`src/wiring/host.ts` に view の URL と作業ツリー名を渡す）、用語集。orca・browser・none のアダプタは持たない。依存 1
3. **cmux のアダプタで `cmux notify` を打つ**: `src/server/host/adapter/` の `cmux-host.ts` に `noticeView`（論点 6）。cmux の中で手で確かめる。依存 2

## 採らなかった案

- **B サーバが決め、ページは見え方だけ送る**: 上の「候補と選んだわけ」
- **ブラウザの Notification API**: 許可の確認が要り、cmux の埋め込みブラウザで動くか確かめていない
- **cmux 純正の Claude 連携に任せる**（claude を cmux のラッパー経由で起こす）: 文面を cmux が決めるので Claude の発言が OS の通知センターに残る恐れがある（会話内容の扱い）。知らせが tsukumo のタブでなく起動元のターミナルに付く恐れもある
- **3つともバナー**: 完了は回数が多く、そのたびに集中を切る
- **バナーなし**: 手が要る事象（答え待ち・失敗）を即座に知れない
- **ページが文面を組んで送る**: 契約に自由な文字列が乗り、会話の中身が紛れ込む経路になる
- **ポートに cmux の語（`desktop`・`surface`）を出す**: ADR 0015 の「ホストの語彙をポートに漏らさない」に反する。ポートの語は `urgent`
- **起動時に開いたタブの ref を覚えて送る**: 起こし直すと消え、利用者が手で開いたタブ・開き直したタブに付かない（論点 6）

## 既存の ADR との関係

- **ADR 0015（ホスト依存の操作は1つのポート）**: ポートに任意の操作 `noticeView` を足す。「実際の要件がホストの操作を求めたときだけ増やす」に当たり、cmux の語を出さない。持たないホストには付けない形は `checkShown` と同じ
- **ADR 0098（cmux のホスト）**: タブの探し方（論点 2）・失敗の扱い（論点 4）を使い回す。`cmux` を起こすのは `cmux-host.ts` だけのまま
- **ADR 0059・ADR 0062**: 後回しにした「背面のときの通知と音」のうち、cmux の知らせをこの ADR が解く。音と、既定のブラウザ・Orca の知らせは後回しのまま
- **正典の改め**: `docs/architecture/screen-design/notice-and-failure.md`「タブの題の印」の「通知と音は出さない」と、`docs/architecture/screen-design/setting-place.md`「13.6 設定の配置先」の「通知は Orca の機能に任せる」を、この ADR の結論に書き換える

## 残る課題と再検討の条件

| 確かめていないこと                                        | 確かめ方                                                                                                      | 結果が違ったとき                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 時間単位で裏に置いたタブの JS が止まらないか              | cmux で会話の画面を裏に置いたまま1時間以上待ち、そのあいだに答え待ちになったとき知らせが届くかを見る          | 止まるなら、B（サーバが決める）を見直す                                                |
| cmux の窓が別のアプリの後ろにあるときの `document.hidden` | cmux の窓を別のアプリで覆い、表のタブで `cmux browser --surface <ref> eval` を打って `document.hidden` を読む | `visible` のままなら、覆われているあいだは知らせが上がらない。窓の前後を見る手段を探す |

- 利用者が Orca を再び主に使うなら、Orca の実測（論点 1 の Orca の行）から始める
- 既定のブラウザで知らせが要ると言われたら、Notification API を許可の確認の形と合わせて見直す
- 知らせを止めたいと言われたら、歯車に置かない決定（論点 5）を見直す

## 誰が決めたか

対象を cmux に絞ること、手段（`cmux notify` を surface へ打つ・隠れているときだけ・表に戻ったら外す・固定の語と作業ツリー名だけ・歯車に置かず既定で有効）、バナーの分け方は、2026-12-08〜09 に利用者が選んだ。形 A、止めたの語と `urgent`、答えを待って閉じたやり取りを答え待ちとして知らせること、文面の並び（題が語・副題が作業ツリー名）、送り先のタブを知らせるたびに探すことは、この記録を書いた設計役が決めた戻せる選択。
