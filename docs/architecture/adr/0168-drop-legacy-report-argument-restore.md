# 旧い `report` の引数（`sections`・`body`）を読み戻す互換を消す（2026-12-24）

ステータス: 採用

**旧い変種の呼び出し（`sections`・`body` の引数）を、transcript の復元で `components` へ組み直すのをやめる。引数の読みは `components` だけにする。旧い `BeforeAfter`（`components` の部品と `beforeAfter` の塊）を `Compare` の `before-after` に書き換える受け口も消す。** 互換を消すことは利用者が決めた（2026-12-23）。

この ADR は ADR 0043 の「旧い変種の transcript は復元のときに `components` へ組み直す」、ADR 0047 の「旧い `BeforeAfter` は受け口で `Compare` に写す」、ADR 0119 の「`REPORT_ARGUMENT_FIELDS` は19欄に固定し、版は上げない」を覆す。`components` を内部の表現の正にする決定と、見比べの部品を `Compare` 1つにする決定は変えない。

## 根拠

- 旧い変種を最後に書いたのは 2026-10-28 以前。`sections`・`body` の受け付けは ADR 0039 の追記（2026-10-28）で外れている
- 旧い `BeforeAfter` は 2026-11-04 に受け口だけに閉じた形（ADR 0047「後始末」）で、この日より後の書き手は書けない。下の一番古い transcript より前になる
- 手元の transcript で一番古いものは 2026-11-19（`cleanupPeriodDays` の上書きなし）。通常の保持の中では、組み直しが読む記録は無い
- 組み直しと `body` の型つきフェンスの読みは約900行あり、フェンスの読み損ねの数 `brokenFenceCount` はイベントから使われ方の記録まで通っていた

## 残すもの

- 旧い `Decisions`（文字列の `decision`）の読み替え（`readWrittenComponent`・`decisionsOfLegacyComponent`。ADR 0143）。2026-12-18 より前の transcript は保持の中にある
- a2ui の版の本文の形 `sections`（`sdk-report-tool.ts` の `a2uiInputShape`）。書き手が今も見る形で、旧い引数とは別
- 使われ方の記録の読み手（`scripts/runtime/`）。`brokenFenceCount` を読まず、引数の欄名は開いた文字列で読む

## 影響

- `sections`・`body` だけを持つ呼び出しは、`components` が空の `report` になる。2026-10-28 より前の会話を開き直すと `report` の中身が出ない
- `components` に書かれた旧い `BeforeAfter` は知らない部品として落とし、`droppedCount` に数える
- 使われ方の記録から `brokenFenceCount` と引数の欄 `body` を外すので、`REPORT_USAGE_FORMAT_VERSION` を1つ上げる
- `REPORT_ARGUMENT_FIELDS` は19欄から18欄になる。根の schema から導かず固定で持つ方針（ADR 0119 の論点 3）は変えない
- 疑似セッションの `report` は `components` の形で書く

## 採らなかった案

| 案                                               | 採らなかった理由                                                                 |
| ------------------------------------------------ | -------------------------------------------------------------------------------- |
| 読み戻しを残す                                   | 読む記録が通常の保持の中に無く、部品を足すたびに組み直しの側の手当てが要りうる   |
| 組み直しを `test/` へ移して fixture に使う       | テストは部品を直接組む形に移してある。本番で使わない変換器を持ち続ける理由が無い |
| `brokenFenceCount` を `0` のまま記録に書き続ける | 常に同じ値の欄は、集計しても何も分からない                                       |
