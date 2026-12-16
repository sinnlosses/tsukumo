// 掴んで持ってきているものがファイルかの見分け。

/**
 * `dragover` の時点では中身（`files`）がまだ読めないので、種類の並び（`types`）で見る。
 * 受け取れるかどうかは落ちたあとに `sortPromptAttachmentFiles` が決める。
 */
export function carriesFiles(transfer?: DataTransfer): boolean {
  return transfer !== undefined && [...transfer.types].includes("Files")
}
