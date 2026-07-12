import type { AgentContext, AgentMode } from '../types/agent'
import type { AgentSettings } from '../settings/agent-settings'
import { COMPOSER_BLOCK_TYPE } from '@/features/composer/types/composer'
import {
  AGENT_BASE_PROMPT,
  AGENT_MODE_PROMPTS,
  AGENT_RESPONSE_FORMAT_PROMPT,
  AGENT_SKILL_PROMPT,
} from './agent-prompt-constants'
import {
  getBundledAgentSkill,
  getAvailableAgentSkills,
  getDefaultAgentSkills,
} from '../skills/skill-registry'

type AgentBlock = AgentContext['composerOutline'][number]
type AgentPromptSettings = Pick<
  AgentSettings,
  'summaryLanguage' | 'bodyLanguage'
>

interface AgentSystemPromptOptions {
  taskInstructions?: string
  forceLoadedSkillNames?: string[]
}

const LANGUAGE_LABELS: Record<
  AgentPromptSettings[keyof AgentPromptSettings],
  string
> = {
  zh: 'Chinese',
  en: 'English',
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function getBlockLabel(block: AgentBlock) {
  if (block.type === COMPOSER_BLOCK_TYPE.ROOT) {
    return block.title || 'Composer Document'
  }

  if (block.type === COMPOSER_BLOCK_TYPE.FILE) {
    return block.title || block.path || 'Untitled File'
  }

  if (
    block.type === COMPOSER_BLOCK_TYPE.SECTION ||
    block.type === COMPOSER_BLOCK_TYPE.SUBSECTION
  ) {
    return block.title || 'Untitled Section'
  }

  if (block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
    return block.summary || block.title || '(empty paragraph summary)'
  }

  if (
    block.type === COMPOSER_BLOCK_TYPE.FIGURE ||
    block.type === COMPOSER_BLOCK_TYPE.TABLE
  ) {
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
  if (block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH) {
    return block.summary?.trim() ? block.summary : 'No Summary'
  }

  if (
    block.type === COMPOSER_BLOCK_TYPE.FIGURE ||
    block.type === COMPOSER_BLOCK_TYPE.TABLE
  ) {
    return block.title?.trim() ? block.title : 'No Caption'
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
      block =>
        block.type === COMPOSER_BLOCK_TYPE.ROOT || !childIds.has(block.blockId)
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
    if (block.type === COMPOSER_BLOCK_TYPE.ROOT) {
      block.childIds?.forEach(childId => visit(childId))
      return
    }

    const tagName = block.type
    const attributes = formatAttributes({
      blockId: block.blockId,
      loc: formatSourceLocation(block),
      syncStatus: block.syncStatus,
      title:
        block.type === COMPOSER_BLOCK_TYPE.PARAGRAPH ||
        block.type === COMPOSER_BLOCK_TYPE.FIGURE ||
        block.type === COMPOSER_BLOCK_TYPE.TABLE
          ? undefined
          : getBlockLabel(block),
    })
    const text = getBlockText(block).trim()

    lines.push(`<${tagName}${attributes ? ` ${attributes}` : ''}>`)
    if (text) {
      lines.push(escapeXml(text))
    }
    if (block.type === COMPOSER_BLOCK_TYPE.FIGURE) {
      block.imagePaths?.forEach(path => {
        lines.push(`<image ${formatAttributes({ path })} />`)
      })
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

function buildAvailableSkillsXml() {
  const skills = getAvailableAgentSkills()
  const lines = ['<skills>']

  for (const skill of skills) {
    lines.push(
      `<skill ${formatAttributes({
        name: skill.name,
        description: skill.description,
        path: skill.path,
      })} />`
    )
  }

  lines.push('</skills>')
  return lines.join('\n')
}

function buildDefaultSkillsPrompt(mode: AgentMode) {
  const skills = getDefaultAgentSkills(mode)
  if (!skills.length) {
    return ''
  }

  const lines = ['Default loaded skills:']
  for (const skill of skills) {
    lines.push(
      `## ${skill.name}`,
      `Description: ${skill.description}`,
      skill.instructions
    )
  }

  return lines.join('\n')
}

function buildForcedSkillsPrompt(skillNames: string[] = []) {
  if (!skillNames.length) {
    return ''
  }

  const lines = ['Task-loaded skills:']
  for (const name of skillNames) {
    const skill = getBundledAgentSkill(name)
    lines.push(
      `## ${skill.name}`,
      `Description: ${skill.description}`,
      skill.instructions
    )
  }

  return lines.join('\n')
}

function buildLanguagePreferencePrompt(settings: AgentPromptSettings) {
  return `Default language preferences:
- Composer summaries created or rewritten through editSummary should use ${LANGUAGE_LABELS[settings.summaryLanguage]} unless the user explicitly asks for another language.
- Manuscript body prose written into LaTeX source should use ${LANGUAGE_LABELS[settings.bodyLanguage]} unless the user explicitly asks for another language.`
}

export function buildAgentSystemPrompt(
  context: AgentContext,
  mode: AgentMode,
  settings: AgentPromptSettings,
  options: AgentSystemPromptOptions = {}
) {
  return [
    AGENT_BASE_PROMPT,
    AGENT_MODE_PROMPTS[mode],
    buildLanguagePreferencePrompt(settings),
    buildDefaultSkillsPrompt(mode),
    buildForcedSkillsPrompt(options.forceLoadedSkillNames),
    options.taskInstructions,
    AGENT_SKILL_PROMPT,
    'Available skills:',
    buildAvailableSkillsXml(),
    AGENT_RESPONSE_FORMAT_PROMPT,
    'Project skeleton XML:',
    buildComposerSkeletonXml(context),
  ].join('\n')
}
