import { ObjectId, db } from '../../infrastructure/mongodb.mjs'
import ProjectGetter from '../Project/ProjectGetter.mjs'
import ProjectEntityHandler from '../Project/ProjectEntityHandler.mjs'
import DocumentUpdaterHandler from './DocumentUpdaterHandler.mjs'

const PLACEHOLDER_ID_PATTERN = /^__composer_id_[1-9][0-9]*__$/
const BLOCK_ID_PLACEHOLDER_REGEX =
  /@blockid:(?<id>__composer_id_[1-9][0-9]*__)/g
const BLOCK_ID_MARKER_REGEX = /@blockid:(?<id>[A-Za-z][A-Za-z0-9]*)/g
const ALLOCATED_BLOCK_ID_PATTERN = /^b[0-9A-Za-z]+$/
const BLOCK_ID_ALPHABET =
  '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

function encodeBlockIdNumber(number) {
  let value = number
  let encoded = ''

  while (value > 0) {
    encoded = BLOCK_ID_ALPHABET[value % BLOCK_ID_ALPHABET.length] + encoded
    value = Math.floor(value / BLOCK_ID_ALPHABET.length)
  }

  return `b${encoded}`
}

function decodeAllocatedBlockIdNumber(id) {
  if (!ALLOCATED_BLOCK_ID_PATTERN.test(id)) {
    return 0
  }

  let value = 0
  for (const char of id.slice(1)) {
    const digit = BLOCK_ID_ALPHABET.indexOf(char)
    if (digit === -1) {
      return 0
    }
    value = value * BLOCK_ID_ALPHABET.length + digit
  }

  return value
}

function getMaxAllocatedBlockIdNumberFromText(text) {
  let max = 0
  for (const match of text.matchAll(BLOCK_ID_MARKER_REGEX)) {
    const id = match.groups?.id
    if (!id) {
      continue
    }
    max = Math.max(max, decodeAllocatedBlockIdNumber(id))
  }
  return max
}

function collectPlaceholdersFromOps(ops) {
  const placeholders = []
  const seen = new Set()

  for (const item of ops) {
    for (const component of item.op) {
      if (!component || typeof component.i !== 'string') {
        continue
      }

      for (const match of component.i.matchAll(BLOCK_ID_PLACEHOLDER_REGEX)) {
        const placeholder = match.groups?.id
        if (!placeholder || seen.has(placeholder)) {
          continue
        }
        seen.add(placeholder)
        placeholders.push(placeholder)
      }
    }
  }

  return placeholders
}

function replacePlaceholdersInOps(ops, allocatedIds) {
  return ops.map(item => ({
    ...item,
    op: item.op.map(component => {
      if (!component || typeof component.i !== 'string') {
        return component
      }

      return {
        ...component,
        i: component.i.replace(
          BLOCK_ID_PLACEHOLDER_REGEX,
          (marker, placeholder) => {
            const allocatedId = allocatedIds[placeholder]
            if (!allocatedId) {
              throw new Error('Unknown composer block id placeholder')
            }
            return marker.replace(placeholder, allocatedId)
          }
        ),
      }
    }),
  }))
}

async function getProjectMaxAllocatedBlockIdNumber(projectId) {
  const project = await ProjectGetter.promises.getProjectWithoutDocLines(projectId)
  const { docs } = ProjectEntityHandler.getAllEntitiesFromProject(project)
  let max = 0

  for (const { doc } of docs) {
    const docId = doc._id.toString()
    const { lines } = await DocumentUpdaterHandler.promises.getDocument(
      projectId,
      docId,
      -1
    )
    max = Math.max(max, getMaxAllocatedBlockIdNumberFromText(lines.join('\n')))
  }

  return max
}

async function allocateBlockIdNumbers(projectId, count) {
  const projectObjectId = new ObjectId(projectId)
  const now = new Date()
  const counter = await db.composerBlockIdCounters.findOneAndUpdate(
    { _id: projectObjectId },
    {
      $inc: { nextNumber: count },
      $set: { updatedAt: now },
    },
    { returnDocument: 'before' }
  )

  if (counter) {
    return Array.from(
      { length: count },
      (_, index) => counter.nextNumber + index
    )
  }

  const firstNumber = (await getProjectMaxAllocatedBlockIdNumber(projectId)) + 1
  try {
    await db.composerBlockIdCounters.insertOne({
      _id: projectObjectId,
      nextNumber: firstNumber + count,
      initializedAt: now,
      updatedAt: now,
    })
    return Array.from({ length: count }, (_, index) => firstNumber + index)
  } catch (error) {
    if (error?.code !== 11000) {
      throw error
    }
    return await allocateBlockIdNumbers(projectId, count)
  }
}

async function allocateComposerBlockIds(projectId, placeholders) {
  const numbers = await allocateBlockIdNumbers(projectId, placeholders.length)
  return Object.fromEntries(
    placeholders.map((placeholder, index) => [
      placeholder,
      encodeBlockIdNumber(numbers[index]),
    ])
  )
}

export async function replaceComposerBlockIdPlaceholders(projectId, ops) {
  const placeholders = collectPlaceholdersFromOps(ops)
  if (placeholders.length === 0) {
    return { ops, allocatedIds: {} }
  }

  for (const placeholder of placeholders) {
    if (!PLACEHOLDER_ID_PATTERN.test(placeholder)) {
      throw new Error('Invalid composer block id placeholder')
    }
  }

  const allocatedIds = await allocateComposerBlockIds(projectId, placeholders)
  return {
    ops: replacePlaceholdersInOps(ops, allocatedIds),
    allocatedIds,
  }
}
