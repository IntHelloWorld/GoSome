import paperLatexWritingSkill from './paper-latex-writing/SKILL.md?raw'
import softwareEngineeringConferencePaperWritingSkill from './software-engineering-conference-paper-writing/SKILL.md?raw'
import type { AgentMode } from '../types/agent'

export interface AgentSkillSummary {
  name: string
  description: string
  path: string
}

export interface AgentSkill {
  name: string
  description: string
  instructions: string
}

type BundledSkillBase = {
  path: string
  source: string
}

type BundledSkill =
  | (BundledSkillBase & {
      loadMode: 'default'
      defaultModes: AgentMode[]
    })
  | (BundledSkillBase & {
      loadMode: 'dynamic'
    })

type RegisteredSkillBase = {
  path: string
  name: string
  description: string
  instructions: string
}

type RegisteredSkill =
  | (RegisteredSkillBase & {
      loadMode: 'default'
      defaultModes: AgentMode[]
    })
  | (RegisteredSkillBase & {
      loadMode: 'dynamic'
    })

const bundledSkills: BundledSkill[] = [
  {
    path: 'builtin:paper-latex-writing',
    source: paperLatexWritingSkill,
    loadMode: 'default',
    defaultModes: ['writer', 'compile'],
  },
  {
    path: 'builtin:software-engineering-conference-paper-writing',
    source: softwareEngineeringConferencePaperWritingSkill,
    loadMode: 'dynamic',
  },
]

function parseFrontmatter(source: string, path: string) {
  if (!source.startsWith('---\n')) {
    throw new Error(`Skill ${path} is missing frontmatter.`)
  }

  const endIndex = source.indexOf('\n---', 4)
  if (endIndex === -1) {
    throw new Error(`Skill ${path} frontmatter is not closed.`)
  }

  const frontmatter = source.slice(4, endIndex)
  const body = source.slice(endIndex + 4).replace(/^\r?\n/, '')
  const fields = new Map<string, string>()

  for (const line of frontmatter.split(/\r?\n/)) {
    if (!line.trim()) {
      continue
    }

    const match = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(line)
    if (!match) {
      throw new Error(`Skill ${path} has invalid frontmatter line: ${line}`)
    }

    fields.set(match[1], match[2].trim())
  }

  const name = fields.get('name')
  const description = fields.get('description')

  if (!name) {
    throw new Error(`Skill ${path} is missing frontmatter name.`)
  }
  if (!description) {
    throw new Error(`Skill ${path} is missing frontmatter description.`)
  }
  if (!body.trim()) {
    throw new Error(`Skill ${path} has empty instructions.`)
  }

  return {
    name,
    description,
    instructions: body.trim(),
  }
}

function registerSkill(skill: BundledSkill): RegisteredSkill {
  const parsed = parseFrontmatter(skill.source, skill.path)

  if (skill.loadMode === 'default') {
    return {
      path: skill.path,
      loadMode: skill.loadMode,
      defaultModes: skill.defaultModes,
      ...parsed,
    }
  }

  return {
    path: skill.path,
    loadMode: skill.loadMode,
    ...parsed,
  }
}

function buildSkillRegistry() {
  const skills = bundledSkills.map(registerSkill)
  const names = new Set<string>()

  for (const skill of skills) {
    if (names.has(skill.name)) {
      throw new Error(`Duplicate built-in Agent skill name: ${skill.name}`)
    }
    names.add(skill.name)
  }

  return skills
}

const skills = buildSkillRegistry()

export function getAvailableAgentSkills(): AgentSkillSummary[] {
  return skills
    .filter(skill => skill.loadMode === 'dynamic')
    .map(({ name, description, path }) => ({
      name,
      description,
      path,
    }))
}

export function getDefaultAgentSkills(mode: AgentMode): AgentSkill[] {
  return skills
    .filter(
      skill =>
        skill.loadMode === 'default' && skill.defaultModes.includes(mode)
    )
    .map(({ name, description, instructions }) => ({
      name,
      description,
      instructions,
    }))
}

export function loadAgentSkill(name: string): AgentSkill {
  const skill = skills.find(
    item => item.name === name && item.loadMode === 'dynamic'
  )
  if (!skill) {
    throw new Error(`Unknown Agent skill: ${name}`)
  }

  return {
    name: skill.name,
    description: skill.description,
    instructions: skill.instructions,
  }
}

export function getBundledAgentSkill(name: string): AgentSkill {
  const skill = skills.find(item => item.name === name)
  if (!skill) {
    throw new Error(`Unknown Agent skill: ${name}`)
  }

  return {
    name: skill.name,
    description: skill.description,
    instructions: skill.instructions,
  }
}
