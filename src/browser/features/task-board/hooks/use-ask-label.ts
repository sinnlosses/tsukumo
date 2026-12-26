import { askLabel } from "../../../domain/ask-label.ts"
import { useSession } from "../../../stores/session.ts"

export function useAskLabel(): string {
  const characterName = useSession((session) => session.state.character?.name)
  return askLabel(characterName)
}
