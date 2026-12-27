/** URL の1区間をデコードする。壊れた `%` の並びは undefined（外来の例外は受け取ったここで畳む）。 */
export function decodeUriPart(encoded: string): string | undefined {
  try {
    return decodeURIComponent(encoded)
  } catch {
    // 壊れた `%` の並びは区間として読めない
    return undefined
  }
}
