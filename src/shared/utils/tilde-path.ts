/** `home` の下のパスを `~` で縮めた表示にする。下でなければそのまま。 */
export function tildePath(path: string, home: string): string {
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path
}
