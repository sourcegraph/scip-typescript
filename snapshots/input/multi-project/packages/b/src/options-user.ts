import { configure, defaults, type Options } from '@example/a/src/options'

type Point = { x: number; y: number }

function distance(point: Point): number {
  const squared = point.x * point.x + point.y * point.y
  return Math.sqrt(squared)
}

export function useOptions(options: Options): number {
  configure({ verbose: options.dryRun })
  return options.nested.depth + defaults.retries + distance({ x: 1, y: 2 })
}
