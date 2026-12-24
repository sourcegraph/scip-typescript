import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'

import { fromBinary } from '@bufbuild/protobuf'
import { type Document, IndexSchema } from '@scip-code/scip'
import { svelte2tsx } from 'svelte2tsx'
import * as ts from 'typescript'
import { test } from 'uvu'
import * as assert from 'uvu/assert'

import { GlobalCache, ProjectOptions } from './CommandLineOptions.js'
import { indexCommand } from './main.js'
import { ProjectIndexer } from './ProjectIndexer.js'
import { SourceInfo } from './SourceInfo.js'
import { SvelteSupport } from './Svelte.js'

test('svelte2tsx generated declaration conventions', () => {
  const transformed = svelte2tsx(
    `<script lang="ts" generics="Value">
      let { value }: { value: Value } = $props()
    </script>
    <span>{value}</span>`,
    {
      filename: 'Generic.svelte',
      isTsFile: true,
      emitOnTemplateError: true,
    }
  )

  // SvelteSourceInfo canonicalizes these declarations. If an upgrade changes
  // them, update the normalization and documentation filtering together.
  assert.ok(transformed.code.includes('function $$render'))
  assert.ok(transformed.code.includes('type $$ComponentProps'))
  assert.ok(transformed.code.includes('Generic__SvelteComponent_'))

  const legacy = svelte2tsx(
    `<script lang="ts">
      import { count } from './stores.js'
      export let value: string
    </script>
    <span>{$count}: {value}</span>`,
    {
      filename: 'Legacy.svelte',
      isTsFile: true,
      emitOnTemplateError: true,
    }
  )
  assert.ok(legacy.code.includes('return { props:'))
  assert.ok(legacy.code.includes('as {value: string}'))
  assert.ok(legacy.code.includes('let $count = __sveltets_2_store_get(count)'))

  const javascript = svelte2tsx(`<script>export let enabled = false</script>`, {
    filename: 'Javascript.svelte',
    isTsFile: false,
    emitOnTemplateError: true,
  })
  assert.ok(javascript.code.includes('props: {enabled: enabled}'))
})

test('Svelte host preserves modern module resolution and rune modules', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'scip-svelte-'))
  try {
    const packageDirectory = path.join(directory, 'node_modules', 'dual')
    fs.mkdirSync(packageDirectory, { recursive: true })
    fs.writeFileSync(
      path.join(packageDirectory, 'package.json'),
      JSON.stringify({
        name: 'dual',
        exports: {
          '.': {
            import: './import.d.ts',
            require: './require.d.ts',
          },
        },
      })
    )
    fs.writeFileSync(path.join(packageDirectory, 'import.d.ts'), 'export {}')
    fs.writeFileSync(path.join(packageDirectory, 'require.d.ts'), 'export {}')

    const options: ts.CompilerOptions = {
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
    }
    const host = ts.createCompilerHost(options)
    const sourceInfos = new Map<ts.SourceFile, SourceInfo>()
    const svelte = new SvelteSupport(host, options, sourceInfos)
    const containingFile = path.join(directory, 'index.mts')
    const sourceFile = ts.createSourceFile(
      containingFile,
      "import 'dual'",
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS
    )
    sourceFile.impliedNodeFormat = ts.ModuleKind.ESNext
    const statement = sourceFile.statements[0]
    assert.ok(ts.isImportDeclaration(statement))
    assert.ok(ts.isStringLiteral(statement.moduleSpecifier))
    const [resolution] = svelte.resolveModuleNameLiterals(
      [statement.moduleSpecifier],
      containingFile,
      undefined,
      options,
      sourceFile
    )
    assert.ok(
      resolution.resolvedModule?.resolvedFileName.endsWith('import.d.ts')
    )

    const runeModule = path.join(directory, 'counter.svelte.ts')
    fs.writeFileSync(runeModule, 'export const count = 1')
    fs.writeFileSync(path.join(directory, 'counter.svelte'), '<p>component</p>')
    assert.is(svelte.readFile(runeModule), 'export const count = 1')

    const brokenComponent = path.join(directory, 'Broken.svelte')
    fs.writeFileSync(brokenComponent, '<script>')
    let transformError = ''
    const brokenSource = svelte.getSourceFile(
      brokenComponent,
      ts.ScriptTarget.Latest,
      message => {
        transformError = message
      }
    )
    assert.ok(brokenSource)
    assert.ok(transformError.includes('failed to transform'))
    assert.ok(sourceInfos.get(brokenSource)?.isSvelte)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('no-global-caches keeps Svelte source information project-local', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'scip-svelte-'))
  try {
    const fileName = path.join(directory, 'Component.svelte')
    fs.writeFileSync(fileName, '<h1>Hello</h1>\n')
    const cache: GlobalCache = {
      sources: new Map(),
      parsedCommandLines: new Map(),
      indexedFiles: new Set(),
      failedTransforms: new Map(),
      sourceInfos: new Map(),
    }
    const documents: Document[] = []
    const options: ProjectOptions = {
      cwd: directory,
      projectRoot: directory,
      projectDisplayName: directory,
      output: path.join(directory, 'index.scip'),
      inferTsconfig: false,
      progressBar: false,
      yarnWorkspaces: false,
      yarnBerryWorkspaces: false,
      pnpmWorkspaces: false,
      npmWorkspaces: false,
      globalCaches: false,
      indexedProjects: new Set(),
      writeIndex: index => documents.push(...index.documents),
    }
    const config: ts.ParsedCommandLine = {
      options: {
        allowJs: true,
        allowNonTsExtensions: true,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
      },
      fileNames: [fileName],
      errors: [],
    }

    new ProjectIndexer(config, options, cache).index()

    assert.is(documents.length, 1)
    assert.is(documents[0].language, 'Svelte')
    assert.is(cache.sourceInfos.size, 0)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

const brokenSvelteComponent = `<script lang="ts">
  import { x } from './util'
</script>
{#each}
`

function indexSvelteProjects(
  files: Record<string, string>,
  projects: string[],
  globalCaches: boolean
): { paths: string[]; errors: string[]; exitCode: typeof process.exitCode } {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'scip-svelte-'))
  const errors: string[] = []
  const { error: consoleError, log: consoleLog } = console
  const previousExitCode = process.exitCode
  try {
    for (const [name, content] of Object.entries(files)) {
      const fileName = path.join(directory, name)
      fs.mkdirSync(path.dirname(fileName), { recursive: true })
      fs.writeFileSync(fileName, content)
    }
    const output = path.join(directory, 'index.scip')
    console.error = (message: string) => errors.push(message)
    console.log = () => {}
    indexCommand(
      projects.map(project => path.join(directory, project)),
      {
        cwd: directory,
        output,
        inferTsconfig: false,
        progressBar: false,
        yarnWorkspaces: false,
        yarnBerryWorkspaces: false,
        pnpmWorkspaces: false,
        npmWorkspaces: false,
        globalCaches,
        indexedProjects: new Set(),
      }
    )
    const paths = fs.existsSync(output)
      ? fromBinary(IndexSchema, fs.readFileSync(output)).documents.map(
          document => document.relativePath
        )
      : []
    return { paths: paths.sort(), errors, exitCode: process.exitCode }
  } finally {
    console.error = consoleError
    console.log = consoleLog
    process.exitCode = previousExitCode
    fs.rmSync(directory, { recursive: true, force: true })
  }
}

const svelteTsconfig = JSON.stringify({
  compilerOptions: { module: 'esnext', moduleResolution: 'bundler' },
  include: ['**/*'],
})

test('omits and reports components that fail to transform', () => {
  const { paths, errors, exitCode } = indexSvelteProjects(
    {
      'tsconfig.json': svelteTsconfig,
      'util.ts': 'export const x = 1\n',
      'Good.svelte': brokenSvelteComponent.replace('{#each}', '<p>{x}</p>'),
      'Bad.svelte': brokenSvelteComponent,
    },
    ['.'],
    true
  )
  assert.equal(paths, ['Good.svelte', 'util.ts'])
  assert.equal(errors, [
    'warning: omitted 1 file(s) from the index because they failed to transform:\n' +
      '  Bad.svelte: Expected whitespace',
  ])
  assert.is(exitCode, undefined)
})

test('limits the reported paths of components that fail to transform', () => {
  const files: Record<string, string> = {
    'tsconfig.json': svelteTsconfig,
    'util.ts': 'export const x = 1\n',
  }
  for (let i = 1; i <= 7; i++) {
    files[`Bad${i}.svelte`] = brokenSvelteComponent
  }
  const { paths, errors } = indexSvelteProjects(files, ['.'], true)
  assert.equal(paths, ['util.ts'])
  assert.is(errors.length, 1)
  assert.match(errors[0], 'omitted 7 file(s)')
  assert.is(errors[0].match(/Bad\d\.svelte/g)?.length, 5)
  assert.match(errors[0], '... and 2 more')
})

for (const globalCaches of [true, false]) {
  test(`reports a failed component once across projects (globalCaches: ${globalCaches})`, () => {
    const tsconfig = JSON.stringify({
      compilerOptions: { module: 'esnext', moduleResolution: 'bundler' },
      include: ['./*', '../shared/*'],
    })
    const { paths, errors } = indexSvelteProjects(
      {
        'a/tsconfig.json': tsconfig,
        'a/index.ts': 'export const a = 1\n',
        'b/tsconfig.json': tsconfig,
        'b/index.ts': 'export const b = 1\n',
        'shared/Bad.svelte': brokenSvelteComponent,
      },
      ['a', 'b'],
      globalCaches
    )
    assert.equal(paths, ['a/index.ts', 'b/index.ts'])
    assert.is(errors.length, 1)
    assert.match(errors[0], 'omitted 1 file(s)')
  })
}

test.run()
