import type { MapViewBox } from "../../src/shared/architecture-map/map-view.ts"

/** 大のモジュール1つ。名前は id と同じ。差分だけ渡す。 */
export function mapViewBox(id: string, extra: Partial<MapViewBox> = {}): MapViewBox {
  return {
    id,
    title: id,
    level: 1,
    external: false,
    hasChildren: false,
    paths: [],
    problems: [],
    ...extra,
  }
}
