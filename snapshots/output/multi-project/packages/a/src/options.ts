// language TypeScript
// < definition @example/a 1.0.0 src/`options.ts`/

export type Options = {
//          ^^^^^^^ definition @example/a 1.0.0 src/`options.ts`/Options#
  dryRun: boolean
//^^^^^^ definition @example/a 1.0.0 src/`options.ts`/Options#dryRun.
  nested: { depth: number }
//^^^^^^ definition @example/a 1.0.0 src/`options.ts`/Options#nested.
//          ^^^^^ definition @example/a 1.0.0 src/`options.ts`/Options#nested.typeLiteral0:depth.
}

export function configure(settings: { verbose: boolean }): void {
//              ^^^^^^^^^ definition @example/a 1.0.0 src/`options.ts`/configure().
//                        ^^^^^^^^ definition @example/a 1.0.0 src/`options.ts`/configure().(settings)
//                                    ^^^^^^^ definition @example/a 1.0.0 src/`options.ts`/configure().(settings)typeLiteral1:verbose.
  console.log(settings.verbose)
//^^^^^^^ reference typescript 6.0.3 lib/`lib.dom.d.ts`/console.
//        ^^^ reference typescript 6.0.3 lib/`lib.dom.d.ts`/Console#log().
//            ^^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/configure().(settings)
//                     ^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/configure().(settings)typeLiteral1:verbose.
}

export const defaults: { retries: number } = { retries: 3 }
//           ^^^^^^^^ definition @example/a 1.0.0 src/`options.ts`/defaults.
//                       ^^^^^^^ definition @example/a 1.0.0 src/`options.ts`/defaults.typeLiteral2:retries.
//                                             ^^^^^^^ reference @example/a 1.0.0 src/`options.ts`/defaults.typeLiteral2:retries.

