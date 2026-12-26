// 舞台。一覧の下（狭い幅は紙の下）に立ち絵を接地させて置く。締めのひとことの吹き出しの尾はここの顔へ向く。

import type { ReactElement } from "react"

import type { Expression } from "../../../../../../shared/character-pack/expression.ts"
import { portraitAppearance } from "../../../../../domain/portrait-appearance.ts"
import { useSession } from "../../../../../stores/session.ts"
import { Portrait } from "../../../../frame/portrait.tsx"
import styles from "./archive-stage.module.css"

export function ArchiveStage(props: { readonly expression: Expression }): ReactElement {
  const character = useSession((session) => session.state.character)
  const appearance = portraitAppearance(character, props.expression)
  const image = appearance.portraitImage
  return (
    <div className={styles["stage"]} data-character-stage="">
      {image !== undefined && (
        <Portrait
          url={image.url}
          fallbackUrl={image.fallbackUrl}
          altText={appearance.altText}
          expression={props.expression}
          className={styles["portrait"] ?? ""}
        />
      )}
    </div>
  )
}
