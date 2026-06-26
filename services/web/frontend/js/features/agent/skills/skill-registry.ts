import paperWritingCoreSkill from './paper-writing-core/SKILL.md?raw'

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

type BundledSkill = {
  path: string
  source: string
}

const bundledSkills: BundledSkill[] = [
  {
    path: 'builtin:paper-writing-core',
    source: paperWritingCoreSkill,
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

function buildSkillRegistry() {
  const skills = bundledSkills.map(skill => ({
    path: skill.path,
    ...parseFrontmatter(skill.source, skill.path),
  }))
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
  return skills.map(({ name, description, path }) => ({
    name,
    description,
    path,
  }))
}

export function loadAgentSkill(name: string): AgentSkill {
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
