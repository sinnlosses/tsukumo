# 会話の画面の3列と1本の流れの確認記録: 流れの並び・容器の幅・ぼかしの負荷（2026-11-15）

ステータス: 採用

ADR 0058（`0058-three-column-single-stream.md`）の「実物で確かめたこと」を、文書の上限に収めるために分けた子。決定は親が持ち、この文書は前提を確かめた結果だけを持つ。

値の全件と測り方の細部は `docs/research/conversation-stream-blur-cost-2026-11-15.md`。

- **流れの並び**: `records` を書く口は `grep -rnE '\brecords: ' src/shared/session src/server/session --include='*.ts'` から型の宣言と `turn.ts` の区切りを除いた23か所（末尾に足す14・同じ位置で差し替える7・空にする2）で、並べ替える口は無い。時刻を持つのは `request`・`aside`・`report`・`work-plan`・`speech`・`reaction` で、`detail`・`question` は持たない。疑似セッション（`fixture/fake-session/`。実物の会話は読んでいない）でも届いた順に1本で並ぶ。
- **本文の容器の幅**: 見本を幅ごとに開いて紙の中身の幅を測り、1400px で約 729px、境目の 692px を割るのは約 1345px 未満（論点 4）。
- **ぼかしの負荷**: 見本の読む場面を 1400×900 の headless の Chromium（GPU は SwiftShader）で開き、10秒に増えた CPU 時間を `ps -o cputime= -p <pid>` で描画プロセスと GPU プロセスに分けて、ぼかし 8px・24px・無しで各2〜3回取った。止まって見ている場面の GPU プロセスは 8px で約 61%、24px で約 82%、無しで約 6%（描画プロセスは 1〜5%）。進行の帯の点の無限アニメーション `breathe` だけを止めると、ぼかしがあっても両方 0.1% 以下。
