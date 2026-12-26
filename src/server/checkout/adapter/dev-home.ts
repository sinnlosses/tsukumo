// 開発用のインスタンスのホームを、本体のホームの写しから用意する。
// 写すのは設定とキャラクターパックだけ。会話から書かれたもの（パックの「覚えたこと」を含む）は写さない。

import {
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
} from "node:fs"
import { basename, dirname, join } from "node:path"

import { personaBody, personaWithBody } from "../../../shared/character-pack/persona-section.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { readOptionalFile } from "../../adapter/lib/optional-file.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import { PERSONA_FILE_NAME } from "../../character-pack/adapter/character-pack.ts"
import { hasErrorCode } from "../../core/utils/error-code.ts"

/**
 * `home` がまだ無ければ、`baseHome` から写して作る。
 * 隣で作り終えてから改名するので、写しかけのホームは見えない。
 */
export function prepareDevHome(options: {
  readonly baseHome: string
  readonly home: string
}): void {
  const { baseHome, home } = options
  if (existsSync(home)) {
    return
  }
  mkdirSync(dirname(home), { recursive: true })
  const building = mkdtempSync(`${home}.`)
  try {
    copySetting(baseHome, building)
    copyCharacterPacks(baseHome, building)
    renameSync(building, home)
  } catch (error) {
    rmSync(building, { recursive: true, force: true })
    if (!isAlreadyPrepared(error)) {
      throw error
    }
  }
}

/** 同時に起動した別のインスタンスが、先にホームを作り終えていたか。 */
function isAlreadyPrepared(error: unknown): boolean {
  return hasErrorCode(error, "ENOTEMPTY") || hasErrorCode(error, "EEXIST")
}

function copySetting(from: string, to: string): void {
  const setting = tsukumoHomePath("rememberedDefault", from)
  if (existsSync(setting)) {
    copyFileSync(setting, tsukumoHomePath("rememberedDefault", to))
  }
}

function copyCharacterPacks(from: string, to: string): void {
  const source = tsukumoHomePath("characters", from)
  if (!existsSync(source)) {
    return
  }
  const target = tsukumoHomePath("characters", to)
  // symlink のまま写すと、開発用のインスタンスの書き込みがリンク先の元のパックに届く。
  cpSync(source, target, {
    recursive: true,
    dereference: true,
    mode: constants.COPYFILE_FICLONE,
    filter: (path) => basename(path) !== PERSONA_FILE_NAME && existsSync(path),
  })
  for (const pack of readdirSync(target)) {
    const persona = readOptionalFile(join(source, pack, PERSONA_FILE_NAME))
    if (persona !== undefined) {
      writeFileAtomic(
        join(target, pack, PERSONA_FILE_NAME),
        personaWithBody("", personaBody(persona)),
      )
    }
  }
}
