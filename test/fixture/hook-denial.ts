// hook を起こして確かめるテストが、拒否の記録（共有の git dir の `hook-denials/`）を読み戻す。

import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

/** `repoDir` の拒否の記録の全行（記録がまだ無ければ空）。 */
export function readDenialLines(repoDir: string): readonly string[] {
  const directory = join(repoDir, ".git", "hook-denials")
  try {
    return readdirSync(directory).flatMap((name) =>
      readFileSync(join(directory, name), "utf8")
        .split("\n")
        .filter((line) => line !== ""),
    )
  } catch {
    return []
  }
}
