// 帯と設定のダイアログを、本番の `<Layout>` と同じく並べて描くテスト用の部品。

import type { ComponentProps, ReactElement } from "react"

import { ScreenNavSettingsDialog } from "../../src/browser/components/frame/screen-nav/components/screen-nav-settings-dialog.tsx"
import { ScreenNav as Band } from "../../src/browser/components/frame/screen-nav/screen-nav.tsx"

export function ScreenNav(props: ComponentProps<typeof Band>): ReactElement {
  return (
    <>
      <Band {...props} />
      <ScreenNavSettingsDialog />
    </>
  )
}
