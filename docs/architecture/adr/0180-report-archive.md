# タスクの最終レポートを、画面に描く値だけの JSON として1件1ディレクトリで `~/.tsukumo` に保存する（2026-12-26）

ステータス: 採用

**仕事のセッションで `turn-finished` が届いたとき、そのターンの最後の `report` に `task` があれば、画面に描いた最終レポートを `~/.tsukumo/report-archive/<YYYY-MM-DD>/<HHmmss>-<toolUseId>/` の `report.json` と `images/` に保存する。中身は描いた HTML ではなく、描画に使う値（書き手が書いた部品の一覧・記録から導いた所要時間と回数・締めのセリフ・格納先に置けた画像）だけにする。期限では消さず、利用者が消すまで残す。あとから専用のページで、今の部品の描画で開く。保存した内容は claude へ渡さない。**

変えないもの: 会話のアーカイブが本文を書かないこと・claude の transcript の写しを持たないこと（ADR 0122）・押したときだけ書く「HTML で保存」（ADR 0073）・`report` の契約・会話を claude へ渡してよい2つの例外（`docs/coding-standards/conversation-content-read-back-and-boundary.md`）。

ページの配置・情報の置き場・操作は `docs/architecture/screen-design/report-review.md` が持つ。この ADR は、保存する範囲・形・置き場・寿命と、claude へ渡さない線を決める。

## 何が困っていたか

最終レポートの本文は、日をまたいで手元に残らない。

- 会話のアーカイブは、仕事のターンの `conclusion` を 300 文字まで残すだけで、本文・`checks`・`favor` を書かない
- 「HTML で保存」は、押した1件だけを `~/Downloads/` に書く。押し忘れたレポートは残らず、画面で開き直す手段も無い
- 本文が残る経路は claude の transcript だけで、Claude Code の `cleanupPeriodDays`（読めなければ 30 日）で消える

## 利用者が決めたこと（2026-12-26）

- タスク1つ1つの最終レポートを保存し、あとから見直せるようにする。会話内容の規約の例外は、この依頼を承認とする
- 見直しの画面は、画面のナビの帯に項目を1つ足した専用のページにする

承認の範囲は「画面に描いた `report` の内容」で、紙に描く所要時間・回数と、`report` の引数 `closing`（締めのセリフ。舞台に出る）を含むと読んだ。`closing` は、利用者が見た見本の3案のすべてに出ていた。保存の対象として名指しで確認したものではないので、外すときは `closing` の欄だけを落とす（ほかの形は変わらない）。

論点 1〜6 の答えは書き手が決めた。

## 前提の裏取り

| 論点 | 前提                                                                   | 確かめた場所                                                                                     | 結果                                                                                                              |
| ---- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| 1    | サーバは描いた DOM を持たない                                          | ADR 0073 の決定 3                                                                                | HTML の写しはブラウザが開いているときだけ作れる                                                                   |
| 1    | 紙に描く数の一部は `report` の記録の外にある                           | `src/shared/report/report-check-view.ts` の `recorded`、`src/shared/session/phase-duration.ts`   | 検証の所要・回数は Bash の記録、フェーズごとの所要時間は `work_plan` の記録から導く。無いと申告だけの検証に見える |
| 2    | SDK のターンは1つのやり取りの中で何度も閉じる                          | `src/shared/session/conversation-moment.ts` の `isExchangeClosed`                                | バックグラウンドタスクや委譲の返却で続きのターンが始まると、前の `report` は中間レポートに回る                    |
| 2    | 変更の量・検証・地図は `turn-finished` より前に届く保証が無い          | `report-change-summary`・`report-verification`・`report-map` を流す係                            | 3つとも待たずに裏で数えて流れる                                                                                   |
| 3    | `task` はタスクの ID を1つだけ持つ                                     | `src/shared/report/report-task.ts` の `reportTaskSchema`                                         | レーンで複数のタスクを1ターンで送ると、1件のレポートが複数のタスクを覆う                                          |
| 3    | レーンの決着とタスクの ID をサーバが知っている                         | `src/shared/session/lane-work-plan.ts` の `laneStatusOf`、`src/shared/session/lane.ts` の `Lane` | `merged`・`stopped` と `taskId`・`run` を引ける                                                                   |
| 5    | 部品は1つずつ検証でき、ID で子を指す平らな一覧なので一部が落ちても残る | transcript からの復元が使う `readWrittenComponent`                                               | 辿れない ID は飛ばして描く                                                                                        |

計測（2026-12-26）:

- 使用記録（数だけのログ）の直近 28 ファイルで、`task` のある `report` は 27 日で 276 件（1日の中央値 7 件・最大 35 件）。引数の字数は中央値 2,641・最大 8,136。画像か見比べの部品を含むのは 147 件（53%）
- 架空のデータの試作で、1件 6,008 字の `report.json` を全部読んで見出しだけを返すと、3,650 件で約 105 ms、10,950 件で約 325 ms。OS のキャッシュに載った後の値で、載る前は計測していない
- 画像の容量は計測していない

## 決めたこと

### 論点 1: 保存する形 — 描画に使う値だけの JSON

**採る: 部品の JSON と、紙に描く数と、締めのセリフを `report.json` に、画像を同じディレクトリの `images/` に置く。**

- `report` の記録のうち画面に描くもの: `conclusion`・`keyFigures`・`favor`・`checks`・`task`・`components`・`changeSummary`・`verification`・`map`・`unshelvedImages`。`components` は書き手が書いたままの一覧
- `report` の外の記録から導く数2つ: フェーズごとの所要時間（`phaseTimes`）と、`checks` の1項目ごとの所要時間と回数（`checkRuns`。`checks` と同じ添字）。導く元のツールの入力と `work_plan` の記録は持たない
- 締めのセリフ（`closing`）: 文・表情・書いたパックの名前。パックの名前はセリフと一緒にだけ持つ
- 画像: `Picture`・`Shots`・見比べの部品・選択肢の比較が指すもののうち、格納先に置けたもの（画面に描いたもの）だけを写す。`images` が、書かれたままのパス・写したファイル名・寸法の組を持つ。置けなかった画像は `unshelvedImages` のまま

描かない欄（`waitingLine`・`sessionRemaining`・`sessionSummary`・`title`）、依頼の文、`closing` のほかのセリフ、ツールの入力と結果は持たない。

```jsonc
// report.json（架空の例）
{
  "v": 1,
  "at": "YYYY-MM-DDT18:40:12+09:00",
  "sessionId": "…",
  "project": "tsukumo",
  "taskIds": ["TASK-A", "TASK-B"],
  "task": { "id": "TASK-A", "name": "…", "outcome": "finished", "genre": "work" },
  "conclusion": "…",
  "keyFigures": [],
  "favor": "",
  "checks": [],
  "components": [],
  "changeSummary": { "kind": "none" },
  "verification": { "kind": "none" },
  "phaseTimes": [],
  "checkRuns": [],
  "images": [{ "path": "/…/after.png", "file": "1.png", "width": 1440, "height": 900 }],
  "unshelvedImages": [],
  "closing": { "pack": "tsukumo", "text": "…", "expression": "smile" },
}
```

ファイルの形は tsukumo の内部の型をそのまま書き出さず、保存先の adapter が変換して検査する。読んだあとの型は次のとおり。

```ts
/** `<YYYY-MM-DD>-<HHmmss>-<toolUseId>`。検査を通した文字列だけがディレクトリのパスになる。 */
type ReportArchiveId = string & { readonly __brand: "ReportArchiveId" }

/** 一覧の1行ぶん。`taskIds` は `task.id` が先頭で1件以上。`task` の無いレポートは型に無い。 */
type ArchivedReportHead = {
  readonly id: ReportArchiveId
  readonly at: number
  readonly sessionId: SessionId
  readonly project: string
  readonly task: Extract<ReportTask, { readonly kind: "task" }>
  readonly taskIds: readonly [string, ...string[]]
  readonly conclusion: string
}

type ArchivedReportRow =
  | ({ readonly kind: "readable" } & ArchivedReportHead)
  | { readonly kind: "unreadable"; readonly id: ReportArchiveId }

/** `report` の外の記録から導いて紙に描く数。会話の画面も同じ値から描く。 */
type ReportTiming = {
  readonly phaseTimes: readonly PhaseTimeRow[]
  readonly checkRuns: readonly { readonly runs: number; readonly duration: MeasuredTime }[]
}

type ArchivedReport = ArchivedReportHead & {
  readonly content: Pick<
    ReportRecord,
    | "keyFigures"
    | "favor"
    | "checks"
    | "components"
    | "changeSummary"
    | "verification"
    | "map"
    | "unshelvedImages"
  >
  readonly timing: ReportTiming
  readonly images: readonly {
    readonly path: string
    readonly file: string
    readonly size?: ReportImageSize
  }[]
  readonly closing:
    | { readonly kind: "none" }
    | {
        readonly kind: "speech"
        readonly pack: CharacterPackName
        readonly text: string
        readonly expression: Expression
      }
  /** 今のカタログで描けず落とした部品の数。読むたびに数え、ファイルには持たない。 */
  readonly droppedCount: number
}
```

### 論点 2: 鍵・範囲・書く契機 — `task` のある最終レポートを、ターンが閉じるたびに書く

**採る: 1件の鍵はターンの終わりの時刻と `report` の `toolUseId`。保存するのは、仕事のセッションで `turn-finished` が届いた時点の、そのターンの最後の `report` に `task` があるときだけ。**

- `sessionId`・`project`（会話のアーカイブと同じリポジトリの名前。パスは書かない）・時刻を1件ごとに持つ
- タスクに紐付かないターン・雑談・フェーズのまとめ・復元の再生は残さない

書く係は駆動1代に1つで、次の2つだけを覚える。`held` はそのターンの最後の `report`、`saved` は今のやり取りで保存した1件ごとの ID・`toolUseId`・タスクの ID・載せたレーンの実行。

| 届いたもの                                                                                        | すること                                                                                                                        |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `request`                                                                                         | `held` と `saved` を空にする                                                                                                    |
| `report`                                                                                          | `task` があれば `held` に置く。無ければ `held` を空にする                                                                       |
| `turn-finished`（`held` があるとき）                                                              | 画像、`report.json` の順に書く。`saved` に同じ `task.id` の1件があれば、書けたあとに前の1件を消し、載せたレーンの実行を引き継ぐ |
| `report-change-summary`・`report-verification`・`report-map`（`toolUseId` が `saved` にあるとき） | 状態から組み直して `report.json` だけを丸ごと置き換える。ディレクトリが無ければ（利用者が消した）何もしない                     |

- **同じやり取りの同じ `task.id` は、後の1件が前の1件を置き換える。** 前の `report` は中間レポートに回っているため
- **違う `task.id` なら両方残す。** 1つの依頼で2件のタスクを続けて進めると、画面では前のほうが中間レポートになるが、そのタスクにとっては最終レポートなので

### 論点 3: 複数のタスクを覆うレポート — 1件のまま `taskIds` から指す

**採る: `taskIds` の先頭は `report` の `task.id`。続きは、そのやり取りで決着したレーン（`laneStatusOf` が `merged` か `stopped`）の `taskId` のうち、同じやり取りで保存したほかの1件がまだ載せていない実行（`lane.run`）のもの。**

- 止めたレーンも含める。止めた報告（`outcome` の `stopped`）も1件として残すのと揃える
- タスクの ID でなく実行で数えるのは、止めて同じやり取りで再開したレーンを、再開したほうの報告にも載せるため
- `report` の契約は変えず、タスクごとの部分も持たない。開いたタスクの場所は、見出しにその ID を含むスライドで示し、無ければ先頭を開く

### 論点 4: 置き場と消し方 — キャラクターパックの外で、期限なし

**採る: `~/.tsukumo/report-archive/<YYYY-MM-DD>/<HHmmss>-<toolUseId>/`。画像を先に、`report.json` を最後に書く。**

- パックを消しても消さない。タスクの記録で、キャラクターの記憶ではないため。会話のアーカイブがパックと一緒に消えるのとは扱いが違う
- 期限でも量でも tsukumo は消さない。利用者は、ページの1件の「消す」（確認つき）か、ディレクトリの削除で消す
- 索引のファイルは持たず、一覧は `report.json` を全部読んで作る
- 疑似セッションは別の置き場（`~/.tsukumo/fake-report-archive/`）に書き、利用者の一覧に架空の1件を混ぜない

### 論点 5: 古い保存物 — 部品を1つずつ今のカタログで検証して描く

**採る: 形の版 `v` を持ち、読むときに部品を1つずつ今のカタログで検証して、通った部品だけを今の描画で描く。**

| 状態                                              | 見せ方                                                                                                  |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 部品の一部が検証に落ちた                          | 「今の形では描けない部品が n 件あります」を紙の頭に出す。落ちた部品を子に持つ部品は、その子だけを飛ばす |
| 根の `Report` が落ちた                            | 結論・お願い・検証だけを描く                                                                            |
| `v` が未知・JSON が読めない・`report.json` が無い | 一覧に残し、「開けません」と消す口だけを出す                                                            |

### 論点 6: claude へ渡さない線 — 出すのはページと手続きの応答だけ

**採る: 保存した最終レポートは、`127.0.0.1` のページとその手続きの応答にだけ出す。`systemPrompt`・ツールの戻り値・使い捨ての `query()` には渡さない。**

- ページの「このレポートについて聞く」は、会話の画面の入力欄に、タスクの ID と日付の下書きを入れて移るだけ。保存した内容も保存先のパスも入れない
- 渡すと、会話を claude へ渡してよい例外（2つ）に3つ目を足すことになる。足すには利用者の決定が要る
- ログと診断ログには中身・パスを出さず、失敗は決まった語だけを残す

## 採らなかった案

- **描いた HTML で保存する**: サーバは DOM を持たないので、ブラウザが閉じていると作れない。部品の描画を直しても古いレポートに効かない
- **やり取りの `SessionEvent` の列を保存し、復元と同じ畳み込みで描く**: `work_plan` と Bash の記録（コマンドの字）まで保存が要り、規約の例外が広がる。`SessionEvent` の形に縛られ、`PROTOCOL_VERSION` はすでに 84 で変わる頻度も高い
- **画像はパスだけを持つ**: `/tmp` の撮影物は消えるので、開けない画像が増える。ADR 0073 の書き出しも画像を埋め込んでいる
- **タスクの無いレポートも残す**: 依頼は「タスク1つ1つの最終レポート」で、一覧の手がかり（タスクの ID・エピック）も持てない
- **やり取りが閉じてから1回だけ書く**: 待つあいだにプロセスが終わるとレポートが落ちる。1つの依頼で2件のタスクを続けて進めると、前のタスクの最終レポートが中間レポート扱いで残らない
- **タスクごとに分割する・タスクの ID ごとのディレクトリに置く**: 複数のタスクを覆う1件を複製するか、指す先のファイルを別に持つことになる
- **`report` にタスクとスライドの対応の欄を足す**: 書き手の欄が増える。スライドの見出しの ID で足りる
- **会話のアーカイブの JSONL か、日ごとの JSONL に相乗りする**: 後から届く値での書き直しと1件の削除で、共有のファイルを書き換えることになる。アーカイブは「パックを消すと一緒に消える」「`systemPrompt` に載る」の2つの線も持ち、どちらも最終レポートに当てはまらない
- **索引のファイルを持つ**: 見出しの持ち主が2つになり、食い違いを直す処理が要る。計測では、索引なしで約 11,000 件を 0.3 秒台で読める

## 既存の ADR との関係

- **ADR 0122**: ピンのセッションのために transcript の写しを tsukumo が持つことはしない、という決定は変えない。保存するのは画面に描いた最終レポートだけで、依頼・ツールの入出力・途中のレポートを含む transcript の写しではなく、セッションの復元にも使わない
- **ADR 0073**: 「HTML で保存」は、人に渡すために押した1件を `~/Downloads/` に書く別枠のまま残す。こちらは tsukumo が自分で書き、あとから読み戻すので、書き出してよいものの表に4つ目の例外として足す

## 失うもの・既知の限界

- **会話を手元に残す量が増える。** 最終レポートの本文と画像が、期限なしで同じマシンに残る。スクリーンショットに写ったものも残る
- **置き換えは駆動の代をまたがない。** やり取りの途中で駆動を起こし直すと、続きの報告は前の1件を置き換えず、同じタスクが2件になる
- **パックを消して同じ ID で作り直すと、前のキャラクターの締めのセリフを新しいキャラクターが言う。** 頻度が低く、claude へは渡らないので受け入れる
- **この機能が動き出す前のレポートは残らない。** transcript を遡って取り込むことはしない

## 見直す条件

- 一覧の所要が 1 秒を超えたら、索引を再検討する
- 保存先の大きさを利用者が気にしたら、画像の保持期間か総量の上限を再検討する

## 変わる文

- この ADR と同じ変更で直す: `docs/coding-standards/conversation-content.md`、`docs/coding-standards/conversation-content-read-back-and-boundary.md`、`docs/architecture/conversation-safety.md`、`docs/architecture/character-pack.md`、`docs/architecture/chat-mode/conversation-archive.md`、`docs/requirements/constraint-and-environment.md`、`docs/readme/configuration.md`、`docs/glossary/view.md`、`docs/glossary/conversation-archive.md`
- 保存を実装するタスクが直す: 画像を「書き出さない」と書いた `docs/architecture/display/reading-time.md` と、画像の格納先（`report-image-shelf.ts`）の先頭のコメント
