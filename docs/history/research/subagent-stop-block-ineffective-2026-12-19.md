# ワークフローの agent で SubagentStop の block が効かなかった記録（2026-12-19）

GH-3303 の判断の根拠。凍結した記録で、正典ではない。

## 経緯

- 実装役の agent が実装の範囲の最後のフェーズまで申告せずに終わろうとするのを、`SubagentStop` フックが `decision: "block"` で止めていた
- 2026-12-18 の監査（機械の検査の洗い出し）が、委譲先の transcript の構造だけを数えた。block は1,038件で、ほぼ全件が効かないまま agent が終わっていた。tsukumo-plugins の handback-guard の `SubagentStop` 経路でも33件中29件が効いていなかった

## 2026-12-19 の再確認

- 方法: `~/.claude/projects/` 配下の transcript から、`SubagentStop` フックの差し戻しを示す文言を含むユーザー側のメッセージを数え、その後に agent の発話が続くかを見た（会話の中身は読まず、構造だけ）
- 結果: 差し戻しが agent に届いたのは2件だけで、監査の block 1,038件と比べて桁違いに少ない。block を返しても、ほとんどは agent に届かず終了した
- 疑似のワークフローの agent を起こす E2E は無く、block の効きを直接測る手段は追加していない

## 決定

- `implementerStopHooks` は終了を止めず、申告せずに終わった agent を `implementer-stop-unreported` で記録するだけにした
- ワークプランの進み具合は、返却の注記と `work_plan` の差し戻しが補う
