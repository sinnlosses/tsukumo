// 捕まえた値を、理由として見せる文にする道具。

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "原因不明"
}
