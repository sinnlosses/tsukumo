/** バイト数（`B` / `KB` / `MB`、1024 刻み）。KB は整数、MB は小数1桁。 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`
  }
  const kb = Math.round(bytes / 1024)
  if (kb < 1024) {
    return `${String(kb)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
