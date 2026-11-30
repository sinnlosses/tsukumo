import { readdirSync } from "node:fs"
import { join } from "node:path"

/** `directory` 以下の Markdown を絶対パスで返す。凍結した記録の `history` は降りない。 */
export function listMarkdownFiles(directory: string): readonly string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) {
      return entry.name === "history" ? [] : listMarkdownFiles(path)
    }
    return entry.name.endsWith(".md") ? [path] : []
  })
}
