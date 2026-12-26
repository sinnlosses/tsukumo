import { stat } from "node:fs/promises"
import { isAbsolute } from "node:path"

/** 絶対パスで、実在するディレクトリを指すか。 */
export async function isExistingDirectory(path: string): Promise<boolean> {
  return (
    isAbsolute(path) &&
    (await stat(path).then(
      (stats) => stats.isDirectory(),
      () => false,
    ))
  )
}
