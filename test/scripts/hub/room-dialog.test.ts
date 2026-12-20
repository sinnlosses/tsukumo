// 作業ツリーの削除のダイアログの HTML を検証する。

import { describe, expect, it } from "vitest"

import { worktreeRemoveDialogHtml } from "../../../scripts/hub/room-dialog.ts"

describe("worktreeRemoveDialogHtml", () => {
  it("押すボタンを左に、初めのフォーカスを持つキャンセルを右に置く", () => {
    const buttons = [...worktreeRemoveDialogHtml().matchAll(/<button [^>]*>[^<]*<\/button>/g)].map(
      ([button]) => button,
    )

    expect(buttons).toEqual([
      expect.stringContaining('class="worktree-remove-submit"'),
      expect.stringMatching(/class="worktree-remove-cancel" autofocus>キャンセル</),
    ])
  })

  it("消す道具の名前（Orca）を出さない", () => {
    expect(worktreeRemoveDialogHtml()).not.toMatch(/Orca|orca/)
  })
})
