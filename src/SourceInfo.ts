import * as ts from 'typescript'

import { Range } from './Range.js'
import { ScipSymbol } from './ScipSymbol.js'

export interface SourceInfo {
  readonly fileName: string
  /** Original user-authored source, not the transformed TypeScript program text. */
  readonly originalText: string
  readonly language?: string
  readonly isSvelte: boolean
  /** Set when the source could not be transformed into TypeScript. */
  readonly transformError?: string

  range(node: ts.Node): Range | undefined
  /**
   * Overrides symbol assignment for declarations in this source file.
   * Return undefined to use normal TypeScript symbol assignment.
   * Use symbolForNode to resolve related declarations, never node itself.
   */
  declarationSymbol(
    node: ts.Node,
    symbolForNode: (node: ts.Node) => ScipSymbol
  ): ScipSymbol | undefined
  /**
   * Drops data that is only needed while this file is indexed. Later calls
   * rebuild it on demand.
   */
  releaseCaches(): void
}

export function typescriptSourceInfo(sourceFile: ts.SourceFile): SourceInfo {
  return {
    fileName: sourceFile.fileName,
    originalText: sourceFile.getText(),
    isSvelte: false,
    range: node => Range.fromNode(node),
    declarationSymbol: () => undefined,
    releaseCaches: () => {},
  }
}
