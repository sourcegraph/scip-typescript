// language TypeScript
// < definition @example/b 1.0.0 src/`options-user.ts`/

import { configure, defaults, type Options } from '@example/a/src/options'
//       ^^^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/configure().
//                  ^^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/defaults.
//                                 ^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/Options#
//                                                ^^^^^^^^^^^^^^^^^^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/

type Point = { x: number; y: number }
//   ^^^^^ definition @example/b 1.0.0 src/`options-user.ts`/Point#
//             ^ definition @example/b 1.0.0 src/`options-user.ts`/Point#x.
//                        ^ definition @example/b 1.0.0 src/`options-user.ts`/Point#y.

function distance(point: Point): number {
//       ^^^^^^^^ definition @example/b 1.0.0 src/`options-user.ts`/distance().
//                ^^^^^ definition @example/b 1.0.0 src/`options-user.ts`/distance().(point)
//                       ^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/Point#
  const squared = point.x * point.x + point.y * point.y
//      ^^^^^^^ definition local 2
//                ^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/distance().(point)
//                      ^ reference @example/b 1.0.0 src/`options-user.ts`/Point#x.
//                          ^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/distance().(point)
//                                ^ reference @example/b 1.0.0 src/`options-user.ts`/Point#x.
//                                    ^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/distance().(point)
//                                          ^ reference @example/b 1.0.0 src/`options-user.ts`/Point#y.
//                                              ^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/distance().(point)
//                                                    ^ reference @example/b 1.0.0 src/`options-user.ts`/Point#y.
  return Math.sqrt(squared)
//       ^^^^ reference typescript 6.0.3 lib/`lib.es5.d.ts`/Math#
//       ^^^^ reference typescript 6.0.3 lib/`lib.es5.d.ts`/Math.
//       ^^^^ reference typescript 6.0.3 lib/`lib.es2015.core.d.ts`/Math#
//       ^^^^ reference typescript 6.0.3 lib/`lib.es2015.symbol.wellknown.d.ts`/Math#
//       ^^^^ reference typescript 6.0.3 lib/`lib.es2025.float16.d.ts`/Math#
//            ^^^^ reference typescript 6.0.3 lib/`lib.es5.d.ts`/Math#sqrt().
//                 ^^^^^^^ reference local 2
}

export function useOptions(options: Options): number {
//              ^^^^^^^^^^ definition @example/b 1.0.0 src/`options-user.ts`/useOptions().
//                         ^^^^^^^ definition @example/b 1.0.0 src/`options-user.ts`/useOptions().(options)
//                                  ^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/Options#
  configure({ verbose: options.dryRun })
//^^^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/configure().
//            ^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/configure().(settings)typeLiteral1:verbose.
//                     ^^^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/useOptions().(options)
//                             ^^^^^^ reference @example/a 1.0.0 src/`options.ts`/Options#dryRun.
  return options.nested.depth + defaults.retries + distance({ x: 1, y: 2 })
//       ^^^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/useOptions().(options)
//               ^^^^^^ reference @example/a 1.0.0 src/`options.ts`/Options#nested.
//                      ^^^^^ reference @example/a 1.0.0 src/`options.ts`/Options#nested.typeLiteral0:depth.
//                              ^^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/defaults.
//                                       ^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/defaults.typeLiteral2:retries.
//                                                 ^^^^^^^^ reference @example/b 1.0.0 src/`options-user.ts`/distance().
//                                                            ^ reference @example/b 1.0.0 src/`options-user.ts`/Point#x.
//                                                                  ^ reference @example/b 1.0.0 src/`options-user.ts`/Point#y.
}

