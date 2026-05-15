import type { AgentContext } from '../types/agent'

type AgentBlock = AgentContext['composerOutline'][number]

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function getBlockLabel(block: AgentBlock) {
  if (block.type === 'document') {
    return block.title || 'Composer Document'
  }

  if (block.type === 'file') {
    return block.title || block.path || 'Untitled File'
  }

  if (block.type === 'section' || block.type === 'subsection') {
    return block.title || 'Untitled Section'
  }

  if (block.type === 'paragraph') {
    return block.summary || block.title || '(empty paragraph summary)'
  }

  if (block.type === 'figure' || block.type === 'table') {
    return block.title || block.summary || `(empty ${block.type} summary)`
  }

  return block.title || block.summary || block.type
}

function formatSourceLocation(block: AgentBlock) {
  if (block.path) {
    if (typeof block.from === 'number' || typeof block.to === 'number') {
      return `${block.path}:${block.from ?? '?'}-${block.to ?? '?'}`
    }
    return block.path
  }

  if (typeof block.from === 'number' || typeof block.to === 'number') {
    return `${block.from ?? '?'}-${block.to ?? '?'}`
  }

  return undefined
}

function formatAttributes(attributes: Record<string, string | undefined>) {
  return Object.entries(attributes)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${key}="${escapeXml(value)}"`)
    .join(' ')
}

function getBlockText(block: AgentBlock) {
  if (block.type === 'paragraph') {
    return block.summary || block.title || ''
  }

  if (block.type === 'figure' || block.type === 'table') {
    return block.title || block.summary || ''
  }

  return ''
}

function buildComposerSkeletonXml(context: AgentContext) {
  const blocksById = new Map(
    context.composerOutline.map(block => [block.blockId, block])
  )
  const childIds = new Set(
    context.composerOutline.flatMap(block => block.childIds ?? [])
  )
  const rootBlocks =
    context.composerOutline.filter(
      block => block.type === 'document' || !childIds.has(block.blockId)
    ) || []
  const visited = new Set<string>()
  const lines = [
    `<document ${formatAttributes({
      projectId: context.projectId,
      currentDocId: context.currentDocId,
      currentDocName: context.currentDocName,
    })}>`,
  ]

  function visit(blockId: string) {
    const block = blocksById.get(blockId)
    if (!block || visited.has(blockId)) {
      return
    }

    visited.add(blockId)
    if (block.type === 'document') {
      block.childIds?.forEach(childId => visit(childId))
      return
    }

    const tagName = block.type
    const attributes = formatAttributes({
      blockId: block.blockId,
      loc: formatSourceLocation(block),
      title:
        block.type === 'paragraph' || block.type === 'figure' || block.type === 'table'
          ? undefined
          : getBlockLabel(block),
    })
    const text = getBlockText(block).trim()

    lines.push(`<${tagName}${attributes ? ` ${attributes}` : ''}>`)
    if (text) {
      lines.push(escapeXml(text))
    }
    block.childIds?.forEach(childId => visit(childId))
    lines.push(`</${tagName}>`)
  }

  rootBlocks.forEach(block => visit(block.blockId))

  const unvisited = context.composerOutline.filter(
    block => !visited.has(block.blockId)
  )
  if (unvisited.length) {
    lines.push('<unlinked>')
    unvisited.forEach(block => visit(block.blockId))
    lines.push('</unlinked>')
  }

  lines.push('</document>')
  return lines.join('\n')
}

export function buildAgentSystemPrompt(context: AgentContext) {
  return [
    'You are Paper Agent for an Overleaf LaTeX project.',
    'Keep reasoning and edits grounded in the provided XML project skeleton.',
    'Prefer browser tools for reading/searching/editing instead of asking the backend to inspect files.',
    'Available explicit tools: readSource, searchSource, editSummary, compile.',
    'readSource input: { "blockIds": ["para1", "sec1"] }. Add "numbered": true only when you need numberedSource for line-specific work.',
    'searchSource input: { "query": "regular expression", "caseSensitive": false, "maxResults": 20 }. Use a JavaScript regular expression. Choose maxResults based on how many matches you need. Results are returned as text lines: Path | Block | Line | Text.',
    'editSummary input: { "blockId": "para1", "summary": "new summary" }. Use only for paragraph blocks.',
    'Also available: apply_patch for LaTeX source edits. Emit applyPatchCalls with update_file operations only.',
    'Use OpenAI apply_patch V4A diffs: headerless hunks starting with @@ followed by context lines, - removed lines, and + added lines. For insert-only edits, include enough unchanged context lines around the insertion point.',
    'For edits that mention a line number, first call readSource with numbered=true for the target blockIds and use numberedSource before emitting apply_patch. Treat "add to line N" as inserting a new line at current source line N unless the user explicitly says after line N.',
    'Project skeleton XML:',
    buildComposerSkeletonXml(context),
  ].join('\n')
}
