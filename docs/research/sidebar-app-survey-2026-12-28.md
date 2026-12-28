# 有名なアプリのサイドバーで、設定の位置と追加の入口を比べた結果（2026-12-28）

ステータス: 調査（公式の文書を読んだ記録）。左のセッションのサイドバーを作り直す案の根拠に使った。
責務: 8つのアプリについて、設定の位置・まとまりの追加・項目の追加・畳んだときに残るものの違いと、tsukumo に当てはまる点・当てはまらない点を持つ。
読む時: セッションのサイドバーの入口や設定の位置を変えるとき、その根拠を確かめたいとき。
直す時: 比べたアプリの配置が変わり、当てはまる点の前提が崩れたとき。

見本は `docs/history/mockup/sidebar-redesign-2026-12-28/compare.html`。

## 結論

- 設定は、配置を確認できた5つのうち4つがサイドバー側に置いている。下部に置くのは VS Code と Notion
- まとまり（プロジェクト・ワークスペース）の追加と、項目（チャット・セッション）の追加は、別の入口に分かれている
- 作業ツリーの扱いは3通りある。別の操作にする（VS Code）、項目を始めるときに選ぶ（Codex）、作業ツリー1つを項目そのものにする（Conductor）
- 畳んでもアイコンの列が残ると明記した公式の文書は、8つのどれにも無かった。VS Code で列が残るという理解は、列と一覧が別の部品であることからの推論

## アプリごとの比較

「未確認」は、公式の文書を読めなかったか、書かれていなかったもの。「検索の要約」は、本文を読めず検索結果の要約だけで見たもの。

| アプリ    | 設定の位置                                         | まとまりの追加                                                  | 項目の追加                | 作業ツリー                                              | 畳んだとき                                         |
| --------- | -------------------------------------------------- | --------------------------------------------------------------- | ------------------------- | ------------------------------------------------------- | -------------------------------------------------- |
| VS Code   | Activity Bar の最下部の歯車 [V1]。`⌘,` [V2]        | File > Add Folder to Workspace [V3]                             | 対象外                    | Source Control の Worktrees > Create Worktree [V4]      | `⌘B` で Side Bar を閉じる [V2]。列が残ることは推論 |
| Codex     | メニューか `⌘,` [C1]。サイドバー内のボタンは未確認 | 見出し Chats の隣の「Add new project」か `⌘O` [C2][C3]          | 新しいチャット `⌘N` [C3]  | 新しいチャットの入力欄で「Worktree」と元のブランチ [C5] | `⌘B` で開閉 [C3]。残るものは未確認                 |
| Conductor | サイドナビの Settings ボタン [D1]                  | Open project・Open GitHub project・Quick start の3択 [D2][D3]   | New workspace [D4]        | ワークスペース1つが作業ツリー1つ [D4]                   | `⌘B`（検索の要約）。残るものは未確認               |
| Linear    | 左上のワークスペース名 > Settings [L1]             | Switch workspace > Create or join [L1]。チームは設定の「+」[L2] | 左上のアイコンか `C` [L3] | 対象外                                                  | `[` で全体を畳む [L4]（2023 年の記録）             |
| Notion    | サイドバーの下部 [N1]                              | 下部のワークスペース名のメニュー [N2]                           | 作成のメニューか「+」[N1] | 対象外                                                  | `<<` か `⌘\` で畳む [N1]。残るものは未確認         |
| Cursor    | 未確認                                             | 未確認                                                          | 未確認                    | 未確認                                                  | 未確認                                             |
| Slack     | 未確認                                             | 未確認                                                          | 未確認                    | 対象外                                                  | 未確認                                             |
| Discord   | 未確認                                             | 未確認                                                          | 未確認                    | 対象外                                                  | 未確認                                             |

Cursor は文書の URL が別の製品のページへ転送され、Slack と Discord は取得を断られた。

## tsukumo に当てはまる点

- 設定をサイドバー側に置くこと。設定の5つの面のうち4つは全部のセッションに効くので、選んだセッション1件を名乗る帯より、全部のセッションを並べるサイドバーのほうが範囲に合う
- プロジェクトの追加とセッションの追加を別の入口にすること。1つのダイアログに混ざっている今の形が、別のプロジェクトを加えられない原因の1つになっている
- 作業ツリーの追加を別の操作として残すこと。tsukumo は1つの作業ツリーに複数のセッションを置けるので、Conductor のように作業ツリーを項目そのものにはできない

## 当てはまらない点

- フォルダを開く操作。比べたアプリは手元で動くネイティブのアプリで、OS のフォルダ選択をそのまま使える。tsukumo はブラウザの画面なので、選んだフォルダの絶対パスを画面から取得できない。サーバの側で経路を用意する必要がある
- まとまりをメニューバーやワークスペースの切り替えに入れる形。tsukumo は全部のプロジェクトを1つのサイドバーに並べるので、切り替えは要らない

## 出典

2026-12-28 に確認した。

- [V1] https://code.visualstudio.com/docs/configure/profiles
- [V2] https://code.visualstudio.com/docs/editing/getting-started/userinterface
- [V3] https://code.visualstudio.com/docs/editing/workspaces/multi-root-workspaces
- [V4] https://code.visualstudio.com/docs/sourcecontrol/branches-worktrees
- [C1] https://learn.chatgpt.com/docs/reference/settings
- [C2] https://learn.chatgpt.com/docs/reference/troubleshooting
- [C3] https://learn.chatgpt.com/docs/reference/commands.md
- [C5] https://learn.chatgpt.com/docs/environments/git-worktrees
- [D1] https://www.conductor.build/docs/reference/settings
- [D2] https://www.conductor.build/docs/first-workspace
- [D3] https://www.conductor.build/changelog/0.95.0-agents-that-manage-your-local-workspaces
- [D4] https://www.conductor.build/docs/guides/git-worktrees/run-claude-code-with-git-worktrees
- [L1] https://linear.app/docs/workspaces
- [L2] https://linear.app/docs/teams
- [L3] https://linear.app/docs/creating-issues
- [L4] https://linear.app/changelog/unpublished-collapsible-sidebar
- [N1] https://www.notion.com/help/navigate-with-the-sidebar
- [N2] https://www.notion.com/help/create-delete-and-switch-workspaces
- 本文を読めなかったもの: https://slack.com/help/articles/1500002200741-Switch-between-workspaces 、https://support.discord.com/hc/en-us/articles/204849977-How-do-I-create-a-server
