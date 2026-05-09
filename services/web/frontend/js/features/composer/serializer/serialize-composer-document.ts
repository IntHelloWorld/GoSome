import type { ComposerBlock, ComposerDocument } from '../types/composer'

function escapeAttribute(value: string) {
  return value.replace(/"/g, '&quot;')
}

function serializeBlockOpen(block: ComposerBlock) {
  const attrs = [
    `id="${escapeAttribute(block.id)}"`,
    `type="${block.type}"`,
    `parent="${escapeAttribute(block.parentId ?? 'null')}"`,
  ]

  return `<!-- wf:block ${attrs.join(' ')} -->`
}

function serializeMultilineField(label: string, value?: string) {
  if (!value?.trim()) {
    return []
  }

  const lines = value.replace(/\r\n/g, '\n').split('\n')
  if (lines.length === 1) {
    return [`${label}: ${lines[0]}`]
  }

  return [`${label}: |`, ...lines.map(line => `  ${line}`)]
}

function headingPrefix(block: ComposerBlock) {
  if (
    block.type !== 'section' &&
    block.type !== 'subsection' &&
    block.type !== 'subsubsection'
  ) {
    return ''
  }

  return '#'.repeat(Math.max(2, block.sectionLevel ?? 3) - 1)
}

function serializeBody(block: ComposerBlock): string[] {
  if (
    block.type === 'section' ||
    block.type === 'subsection' ||
    block.type === 'subsubsection'
  ) {
    const lines = [`${headingPrefix(block)} ${block.title || 'Untitled Section'}`]
    return [...lines, ...serializeMultilineField('summary', block.summary.text)]
  }

  if (block.type === 'paragraph') {
    return [
      ...(block.content?.trim() ? [block.content] : ['']),
      ...serializeMultilineField('summary', block.summary.text),
    ]
  }

  const structuredLines = [
    ...serializeMultilineField('caption', block.caption),
    ...serializeMultilineField('summary', block.summary.text),
  ]

  if (block.type === 'figure' && block.imagePaths?.length) {
    structuredLines.push('imagePaths:')
    structuredLines.push(...block.imagePaths.map(path => `- ${path}`))
  }

  if (block.content?.trim()) {
    structuredLines.push('source: |')
    structuredLines.push(
      ...block.content.replace(/\r\n/g, '\n').split('\n').map(line => `  ${line}`)
    )
  }

  return structuredLines.length > 0 ? structuredLines : ['']
}

function serializeBlockTree(
  document: ComposerDocument,
  blockId: string,
  lines: string[]
) {
  const block = document.blocks[blockId]
  if (!block || block.type === 'document') {
    block?.childIds?.forEach(childId =>
      serializeBlockTree(document, childId, lines)
    )
    return
  }

  lines.push(serializeBlockOpen(block))
  lines.push(...serializeBody(block))
  lines.push('<!-- /wf:block -->')
  lines.push('')

  block.childIds?.forEach(childId => serializeBlockTree(document, childId, lines))
}

export function serializeComposerDocument(document: ComposerDocument): string {
  const lines: string[] = ['# Composer Document', '']
  serializeBlockTree(document, document.rootId, lines)
  return `${lines.join('\n').trimEnd()}\n`
}
