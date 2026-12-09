// 記憶1件の本文の欄。パンくず・題・種類・更新日・閲覧のみの印・説明・本文・ファイルのパスを縦に積み、内側で転がる。
// 余白は置く側（記憶の面の枠・記憶の一覧モードの右の欄）が子の `<section>` に付ける。

import type { ComponentType, ReactElement } from "react"

import { Badge } from "../../../components/ui/badge/badge.tsx"
import { Button } from "../../../components/ui/button/button.tsx"
import { ChevronLeftIcon } from "../../../components/ui/icon/icon.tsx"
import type { AutoMemoryArticleView } from "../domain/auto-memory-article.ts"
import { autoMemoryTypeLabel } from "../domain/auto-memory-overview.ts"
import styles from "./auto-memory-article.module.css"

/** 本文の描き手。`knownIds` にそのまま当たる行き先のリンクは `onJump` を呼ぶ。 */
export type AutoMemoryBodyRenderer = ComponentType<{
  readonly text: string
  readonly knownIds: ReadonlySet<string>
  readonly onJump: (id: string) => void
}>

export function AutoMemoryArticle(props: {
  readonly article: AutoMemoryArticleView
  /** 題の DOM の id。置く側の枠が `aria-labelledby` で指す。 */
  readonly titleId: string
  readonly Body: AutoMemoryBodyRenderer
}): ReactElement {
  const { article, Body } = props
  const { entry, breadcrumb } = article
  return (
    <section aria-label={`${entry.title} の本文`} className={styles["auto-memory-article"]}>
      {breadcrumb.kind === "some" && (
        <nav aria-label="記憶のつながり" className={styles["auto-memory-article-breadcrumb"]}>
          <Button
            variant="ghost"
            size="action"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["auto-memory-article-back"]}
            onClick={breadcrumb.onBack}
          >
            <ChevronLeftIcon />
            {breadcrumb.previousTitle} に戻る
          </Button>
        </nav>
      )}
      <h3 id={props.titleId} className={styles["auto-memory-article-title"]}>
        {entry.title}
      </h3>
      <p className={styles["auto-memory-article-meta"]}>
        <Badge tone="neutral" className={styles["auto-memory-article-type"]}>
          {autoMemoryTypeLabel(entry.type)}
        </Badge>
        <span>{`更新 ${article.updatedOn}`}</span>
        <span className={styles["auto-memory-article-readonly"]}>閲覧のみ</span>
      </p>
      {entry.description !== undefined && (
        <p className={styles["auto-memory-article-description"]}>{entry.description}</p>
      )}
      <article aria-label="本文">
        <Body text={entry.body} knownIds={article.knownFileNames} onJump={article.onJump} />
      </article>
      <p className={styles["auto-memory-article-path"]}>{article.path}</p>
    </section>
  )
}
