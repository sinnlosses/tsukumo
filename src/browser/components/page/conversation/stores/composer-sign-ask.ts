// 地図の「兆候について聞く」が置いた下書きを、入力欄の末尾へ足す。送らない。
// 地図の機能は会話の store を読まないので、会話の側が地図の store を購読する。読み込み時に1回だけ購読を始める。

import { useArchitectureMapSelection } from "../../../../features/architecture-map/architecture-map-selection.ts"
import { useComposerDraft } from "./composer-draft.ts"

useArchitectureMapSelection.subscribe((state) => {
  if (state.signAsk === undefined) {
    return
  }
  useComposerDraft.getState().appendParagraphToDraft(state.signAsk)
  state.consumeSignAsk()
})
