#!/usr/bin/env node
import * as child_process from 'child_process'
import * as fs from 'fs'
import { EOL } from 'os'
import * as path from 'path'
import * as url from 'url'

import { create, toBinary } from '@bufbuild/protobuf'
import {
  type Index,
  IndexSchema,
  MetadataSchema,
  TextEncoding,
  ToolInfoSchema,
} from '@scip-code/scip'
import * as ts from 'typescript'

import packageJson from '../package.json' with { type: 'json' }

import {
  GlobalCache,
  mainCommand,
  MultiProjectOptions,
  ProjectOptions,
} from './CommandLineOptions.js'
import { inferTsconfig } from './inferTsconfig.js'
import { ProjectIndexer } from './ProjectIndexer.js'
import { svelteFileExtension } from './Svelte.js'

// Limits log spam in projects where many files fail to transform.
const maxReportedFailedTransforms = 5

export function main(): void {
  mainCommand((projects, options) => indexCommand(projects, options)).parse(
    process.argv
  )
  return
}

export function indexCommand(
  projects: string[],
  options: MultiProjectOptions
): void {
  if (options.yarnWorkspaces) {
    projects.push(...listYarnWorkspaces(options.cwd, 'tryYarn1'))
  } else if (options.yarnBerryWorkspaces) {
    projects.push(...listYarnWorkspaces(options.cwd, 'yarn2Plus'))
  } else if (options.pnpmWorkspaces) {
    projects.push(...listPnpmWorkspaces(options.cwd))
  } else if (options.npmWorkspaces) {
    projects.push(...listNpmWorkspaces(options.cwd))
  } else if (projects.length === 0) {
    projects.push(options.cwd)
  }
  options.cwd = makeAbsolutePath(process.cwd(), options.cwd)
  options.output = makeAbsolutePath(options.cwd, options.output)
  if (!options.indexedProjects) {
    options.indexedProjects = new Set()
  }
  const output = fs.openSync(options.output, 'w')
  let documentCount = 0
  const writeIndex = (index: Index): void => {
    documentCount += index.documents.length
    fs.writeSync(output, toBinary(IndexSchema, index))
  }

  const cache: GlobalCache = {
    sources: new Map(),
    parsedCommandLines: new Map(),
    indexedFiles: new Set(),
    failedTransforms: new Map(),
    sourceInfos: new Map(),
  }
  try {
    writeIndex(
      create(IndexSchema, {
        metadata: create(MetadataSchema, {
          projectRoot: url.pathToFileURL(options.cwd).toString(),
          textDocumentEncoding: TextEncoding.UTF8,
          toolInfo: create(ToolInfoSchema, {
            name: 'scip-typescript',
            version: packageJson.version,
            arguments: [],
          }),
        }),
      })
    )
    // NOTE: we may want index these projects in parallel in the future.
    // We need to be careful about which order we index the projects because
    // they can have dependencies.
    for (const projectRoot of projects) {
      const projectDisplayName = projectRoot === '.' ? options.cwd : projectRoot
      indexSingleProject(
        {
          ...options,
          projectRoot,
          projectDisplayName,
          writeIndex,
        },
        cache
      )
    }
  } finally {
    fs.close(output)
    reportFailedTransforms(cache.failedTransforms, options.cwd)
    if (documentCount > 0) {
      console.log(`done ${options.output}`)
    } else {
      process.exitCode = 1
      fs.rmSync(options.output)
      const prettyProjects = JSON.stringify(projects)
      console.log(
        `error: no files got indexed. To fix this problem, make sure that the TypeScript projects ${prettyProjects} contain input files or reference other projects.`
      )
    }
  }
}

function reportFailedTransforms(
  failedTransforms: Map<string, string>,
  cwd: string
): void {
  if (failedTransforms.size === 0) {
    return
  }
  const lines = [
    `warning: omitted ${failedTransforms.size} file(s) from the index because they failed to transform:`,
  ]
  for (const [fileName, error] of [...failedTransforms].slice(
    0,
    maxReportedFailedTransforms
  )) {
    // Svelte appends a documentation link on a second line.
    lines.push(`  ${path.relative(cwd, fileName)}: ${error.split('\n')[0]}`)
  }
  const remaining = failedTransforms.size - maxReportedFailedTransforms
  if (remaining > 0) {
    lines.push(`  ... and ${remaining} more`)
  }
  console.error(lines.join('\n'))
}

function makeAbsolutePath(cwd: string, relativeOrAbsolutePath: string): string {
  if (path.isAbsolute(relativeOrAbsolutePath)) {
    return relativeOrAbsolutePath
  }
  return path.resolve(cwd, relativeOrAbsolutePath)
}

function indexSingleProject(options: ProjectOptions, cache: GlobalCache): void {
  if (options.indexedProjects.has(options.projectRoot)) {
    return
  }

  options.indexedProjects.add(options.projectRoot)
  let config = ts.parseCommandLine(
    ['-p', options.projectRoot],
    (relativePath: string) => path.resolve(options.projectRoot, relativePath)
  )
  let tsconfigFileName: string | undefined
  if (config.options.project) {
    const projectPath = path.resolve(config.options.project)
    if (ts.sys.directoryExists(projectPath)) {
      tsconfigFileName = path.join(projectPath, 'tsconfig.json')
    } else {
      tsconfigFileName = projectPath
    }
    if (!ts.sys.fileExists(tsconfigFileName)) {
      if (options.inferTsconfig) {
        fs.writeFileSync(tsconfigFileName, inferTsconfig(projectPath))
      } else {
        console.error(`- ${options.projectDisplayName} (missing tsconfig.json)`)
        return
      }
    }
    const loadedConfig = loadConfigFile(tsconfigFileName)
    if (loadedConfig !== undefined) {
      config = loadedConfig
    }
  }

  for (const projectReference of config.projectReferences || []) {
    indexSingleProject(
      {
        ...options,
        projectRoot: projectReference.path,
        projectDisplayName: projectReference.path,
      },
      cache
    )
  }

  if (config.fileNames.length > 0) {
    new ProjectIndexer(config, options, cache).index()
  }
}

// npm installs the bin as a symlink, so compare the real path of the script
// Node was started with.
if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) === url.fileURLToPath(import.meta.url)
) {
  main()
}

function loadConfigFile(file: string): ts.ParsedCommandLine | undefined {
  const absolute = path.resolve(file)

  const readResult = ts.readConfigFile(absolute, path => ts.sys.readFile(path))

  if (readResult.error) {
    throw new Error(
      ts.formatDiagnostics([readResult.error], ts.createCompilerHost({}))
    )
  }
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const config = readResult.config
  // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
  if (config.compilerOptions !== undefined) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
    config.compilerOptions = {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      ...config.compilerOptions,
      ...defaultCompilerOptions(file),
    }
  }
  const basePath = path.dirname(absolute)
  // Keep configFileName unset as before: setting it changes module/type-root
  // resolution for ordinary TypeScript projects based on the indexer cwd.
  const result = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    basePath,
    undefined,
    undefined,
    undefined,
    [svelteFileExtension]
  )
  if (result.fileNames.some(fileName => fileName.endsWith('.svelte'))) {
    const options = result.options as ts.CompilerOptions & {
      allowNonTsExtensions?: boolean
    }
    options.allowNonTsExtensions = true
    // A component without `lang="ts"` is represented as JavaScript by
    // svelte2tsx and must remain importable even when the project omits allowJs.
    options.allowJs = true
  }
  const errors: ts.Diagnostic[] = []
  for (const error of result.errors) {
    if (error.code === 18003) {
      // Ignore errors about missing 'input' fields, example:
      // > TS18003: No inputs were found in config file 'tsconfig.json'. Specified 'include' paths were '[]' and 'exclude' paths were '["out","node_modules","dist"]'.
      // The reason we ignore this error here is because we report the same
      // error at a higher-level.  It's common to hit on a single TypeScript
      // project with no sources when using the --yarnWorkspaces option.
      // Instead of failing fast at that single project, we only report this
      // error if all projects have no files.
      continue
    }
    errors.push(error)
  }
  if (errors.length > 0) {
    console.log(ts.formatDiagnostics(errors, ts.createCompilerHost({})))
    return undefined
  }
  return result
}

function defaultCompilerOptions(configFileName?: string): ts.CompilerOptions {
  const options: ts.CompilerOptions =
    // Not a typo, jsconfig.json is a thing https://sourcegraph.com/search?q=context:global+file:jsconfig.json&patternType=literal
    configFileName && path.basename(configFileName) === 'jsconfig.json'
      ? {
          allowJs: true,
          maxNodeModuleJsDepth: 2,
          allowSyntheticDefaultImports: true,
          skipLibCheck: true,
          noEmit: true,
        }
      : {}
  return options
}

function listNpmWorkspaces(directory: string): string[] {
  const { workspaces = [] } = JSON.parse(
    fs.readFileSync(path.join(directory, 'package.json'), 'utf-8')
  ) as { workspaces?: string[] | { packages?: string[] } }
  // Mirrors npm's @npmcli/map-workspaces: `!pattern` excludes matches unless a
  // later pattern matches it, as in ['packages/*', '!packages/b', 'packages/b'],
  // and directories match with a trailing slash so `!a/**` also excludes `a`.
  const patterns = Array.isArray(workspaces)
    ? workspaces
    : (workspaces.packages ?? [])
  const include: string[] = []
  let exclude: string[] = []
  for (const rawPattern of patterns) {
    const unbanged = rawPattern.replace(/^!+/, '')
    const pattern = unbanged.replace(/^\.?\/+/, '')
    if ((rawPattern.length - unbanged.length) % 2 === 1) {
      exclude.push(pattern)
    } else {
      exclude = exclude.filter(negated => !path.matchesGlob(pattern, negated))
      include.push(pattern)
    }
  }
  return fs
    .globSync(include, { cwd: directory, exclude: ['**/node_modules/**'] })
    .filter(
      match => !exclude.some(negated => path.matchesGlob(`${match}/`, negated))
    )
    .map(match => path.join(directory, match))
    .filter(match => fs.existsSync(path.join(match, 'package.json')))
}

function listPnpmWorkspaces(directory: string): string[] {
  /**
   * Returns the list of projects formatted as:
   * '/Users/user/sourcegraph/client/web:@sourcegraph/web@1.10.1:PRIVATE',
   *
   * See https://pnpm.io/id/cli/list#--depth-number
   */
  const output = child_process.execSync(
    'pnpm ls -r --depth -1 --long --parseable',
    {
      cwd: directory,
      encoding: 'utf-8',
      maxBuffer: 1024 * 1024 * 5, // 5MB
    }
  )

  return output
    .split(EOL)
    .filter(project => project.includes(':'))
    .map(project => project.split(':')[0])
}

function listYarnWorkspaces(
  directory: string,
  yarnVersion: 'tryYarn1' | 'yarn2Plus'
): string[] {
  const runYarn = (cmd: string): string =>
    child_process.execSync(cmd, {
      cwd: directory,
      encoding: 'utf-8',
      maxBuffer: 1024 * 1024 * 5, // 5MB
    })
  const result: string[] = []
  const yarn1WorkspaceInfo = (): void => {
    const output = JSON.parse(
      runYarn('yarn --silent --json workspaces info')
    ) as { data: string }
    const workspaces = JSON.parse(output.data) as Record<
      string,
      { location?: unknown }
    >
    for (const workspace of Object.values(workspaces)) {
      if (typeof workspace.location === 'string') {
        result.push(path.join(directory, workspace.location))
      }
    }
  }
  const yarn2PlusWorkspaceInfo = (): void => {
    const jsonLines = runYarn('yarn --json workspaces list').split(
      /\r?\n|\r|\n/g
    )
    for (let line of jsonLines) {
      line = line.trim()
      if (line.length === 0) {
        continue
      }
      const workspace = JSON.parse(line) as { location?: unknown }
      if (typeof workspace.location === 'string') {
        result.push(path.join(directory, workspace.location))
      }
    }
  }
  if (yarnVersion === 'tryYarn1') {
    try {
      yarn2PlusWorkspaceInfo()
    } catch {
      yarn1WorkspaceInfo()
    }
  } else {
    yarn2PlusWorkspaceInfo()
  }
  return result
}
