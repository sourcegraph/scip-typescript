export type Options = {
  dryRun: boolean
  nested: { depth: number }
}

export function configure(settings: { verbose: boolean }): void {
  console.log(settings.verbose)
}

export const defaults: { retries: number } = { retries: 3 }
