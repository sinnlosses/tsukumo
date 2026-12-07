# docs/history/ の読み方

凍結した記録の置き場。正典ではなく、通常は読まない。理由や経緯を確かめたいときだけ引く。

| 置き場 | 役目 |
| --- | --- |
| `decision.md` | 設計判断のアーカイブ。凍結して残す。正典が指す理由の出典 |
| `mockup/` | 日付つきの画面の見本（HTML・PNG）。値の正典は `theme.css` のトークンと `docs/architecture/screen-design/` |
| `research/` | 調べ物の凍結した記録 |
| `architecture-placement.md` | 置き場所の名前を揃える提案の経緯 |
| `environment-2026-09-09.md` | 2026-09-09 時点の環境の実測値 |
| `retrospect.md` | 横断の振り返りの記録 |
| `maintenance/` | 文書メンテナンスの日付つきの記録 |

## 作業ツリーから外したもの

完了タスクの一覧 `tasks.md` と進行記録 `progress.md` は、作業ツリーから外した。ローカルのタグ `history/2026-10-26` から読める（タグは push していない）。

```bash
git show history/2026-10-26:docs/history/<ファイル名>
```

`<ファイル名>` は `tasks.md` か `progress.md`。

完了タスクの原文は Beads（`tw show <ID>`）と git log が持つ。

どこからも指されていない古い見本・調べ物・文書メンテナンスの記録も、作業ツリーから外した。消したコミットは次で探し、その親のコミットから読む。

```bash
git log --diff-filter=D --name-only -- docs/history/
```

見本のうち、どのテキストからも名前を指されない画像は次で一覧する。`--exclude` は採否が未決の見本などを外し、`--paths` は `git rm` に渡すパスだけを出す。消した画像は上の `git log` で探す。
ページのスクリプトが画像の名前を組み立てて表示する見本は、照合では参照なしと判定されるので `--exclude` で外す。

```bash
node scripts/dev/mockup-unreferenced-image.ts [--exclude <見本の名前>]... [--paths]
```
