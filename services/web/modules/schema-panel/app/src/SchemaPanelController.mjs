import { Readable } from 'stream'
import path from 'path'
import { expressify } from '@overleaf/promise-utils'
import SchemaSummaryHandler from '../../../../app/src/Features/SchemaPanel/SchemaSummaryHandler.mjs'
import AiSummaryService from '../../../../app/src/AiSummaryService.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'
import ProjectGetter from '../../../../app/src/Features/Project/ProjectGetter.mjs'

async function getSummaries(req, res, next) {
  try {
    const { doc_id } = req.params
    const summaries = await SchemaSummaryHandler.promises.getSummariesForDoc(doc_id)
    res.json({ summaries })
  } catch (error) {
    next(error)
  }
}

async function getProjectSummaries(req, res, next) {
  try {
    const { project_id } = req.params
    const summaries = await SchemaSummaryHandler.promises.getSummariesForProject(project_id)
    res.json({ summaries })
  } catch (error) {
    next(error)
  }
}

async function updateSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const {
      summary,
      sectionTitle,
      sectionLevel,
      language,
      from,
      to,
      isVirtual,
      insertAfter,
      insertPosition,
      position,
      anchorParagraphId,
      syncStatus,
    } = req.body

    console.log('[SchemaPanelController] updateSummary:', {
      project_id,
      doc_id,
      paragraph_id,
      summaryLength: summary?.length,
      from,
      to,
      isVirtual,
    })

    const data = {
      summary: summary || '',
      sectionTitle,
      sectionLevel,
      language: language || 'en',
      from: from || 0,
      to: to || 0,
      status: 'completed',
      syncStatus: syncStatus || (summary ? 'summary_unsynced' : 'empty'),
    }
    if (isVirtual !== undefined) data.isVirtual = isVirtual
    if (insertAfter !== undefined) data.insertAfter = insertAfter
    if (insertPosition !== undefined) data.insertPosition = insertPosition
    if (position !== undefined) data.position = position
    if (anchorParagraphId !== undefined) data.anchorParagraphId = anchorParagraphId

    const result = await SchemaSummaryHandler.promises.upsertSummary(
      project_id,
      doc_id,
      paragraph_id,
      data
    )

    console.log('[SchemaPanelController] updateSummary result:', {
      id: result._id,
      status: result.status,
      syncStatus: result.syncStatus,
    })

    res.json({ summary: result })
  } catch (error) {
    console.error('[SchemaPanelController] updateSummary error:', error)
    next(error)
  }
}

async function deleteSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    await SchemaSummaryHandler.promises.deleteSummary(doc_id, paragraph_id)
    console.log('[SchemaPanelController] deleteSummary success:', { project_id, doc_id, paragraph_id })
    res.json({ success: true })
  } catch (error) {
    console.error('[SchemaPanelController] deleteSummary error:', error)
    next(error)
  }
}

async function deleteProjectSummaries(req, res, next) {
  try {
    const { project_id } = req.params
    const result = await SchemaSummaryHandler.promises.deleteAllSummariesForProject(project_id)
    res.json({ success: true, deletedCount: result.deletedCount })
  } catch (error) {
    next(error)
  }
}

async function generateSummary(req, res, next) {
  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const { paragraphText, sectionTitle, language, aiConfig } = req.body

    const generatedSummary = await AiSummaryService.generateSummary(
      paragraphText,
      sectionTitle,
      language || 'en',
      aiConfig
    )

    const result = await SchemaSummaryHandler.promises.upsertSummary(
      project_id,
      doc_id,
      paragraph_id,
      {
        summary: generatedSummary,
        sectionTitle,
        language: language || 'en',
        from: 0,
        to: 0,
        status: 'completed',
        syncStatus: 'synced',
      }
    )

    res.json({ summary: result })
  } catch (error) {
    next(error)
  }
}

async function generateSummaryStream(req, res, next) {
  const abortController = new AbortController()
  req.on('close', () => abortController.abort())

  try {
    const { project_id, doc_id, paragraph_id } = req.params
    const { paragraphText, sectionTitle, language, aiConfig } = req.body

    const result = await AiSummaryService.generateSummaryStream(
      paragraphText,
      sectionTitle,
      language || 'en',
      { abortSignal: abortController.signal, aiConfig }
    )

    const response = result.toTextStreamResponse()
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Transfer-Encoding', 'chunked')

    const nodeReadable = Readable.fromWeb(response.body)
    nodeReadable.pipe(res)

    const generatedSummary = await result.text

    await SchemaSummaryHandler.promises.upsertSummary(
      project_id,
      doc_id,
      paragraph_id,
      {
        summary: generatedSummary,
        sectionTitle,
        language: language || 'en',
        from: 0,
        to: 0,
        status: 'completed',
        syncStatus: 'synced',
      }
    )
  } catch (error) {
    if (error.name === 'AbortError') {
      return
    }
    if (!res.headersSent) {
      next(error)
    }
  }
}

async function generateDocument(req, res, next) {
  try {
    const { paragraph_id } = req.params
    const { summary, sectionTitle, aiConfig } = req.body

    const generatedContent = await AiSummaryService.generateDocument(
      summary,
      sectionTitle,
      aiConfig
    )

    res.json({ documentContent: generatedContent })
  } catch (error) {
    next(error)
  }
}

async function generateDocumentStream(req, res, next) {
  const abortController = new AbortController()
  req.on('close', () => abortController.abort())

  try {
    const { summary, sectionTitle, aiConfig } = req.body

    const result = await AiSummaryService.generateDocumentStream(
      summary,
      sectionTitle,
      { abortSignal: abortController.signal, aiConfig }
    )

    const response = result.toTextStreamResponse()
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Transfer-Encoding', 'chunked')

    const nodeReadable = Readable.fromWeb(response.body)
    nodeReadable.pipe(res)

    await result.text
  } catch (error) {
    if (error.name === 'AbortError') {
      return
    }
    if (!res.headersSent) {
      next(error)
    }
  }
}

async function updateSyncStatus(req, res, next) {
  try {
    const { doc_id, paragraph_id } = req.params
    const { syncStatus } = req.body

    const allowedValues = ['synced', 'summary_unsynced', 'text_unsynced']
    if (!allowedValues.includes(syncStatus)) {
      return res.status(400).json({ error: 'Invalid syncStatus value' })
    }

    const result = await SchemaSummaryHandler.promises.updateSyncStatus(
      doc_id,
      paragraph_id,
      syncStatus
    )

    if (!result) {
      return res.status(404).json({ error: 'Summary not found' })
    }

    res.json({ summary: result })
  } catch (error) {
    next(error)
  }
}

// ─── Section level mapping (LaTeX command type → numeric level) ───

const SECTION_REGEX = /\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\s*(?:\*\s*)?\{/g
const SECTION_LEVEL_MAP = {
  part: 1,
  chapter: 2,
  section: 3,
  subsection: 4,
  subsubsection: 5,
  paragraph: 6,
  subparagraph: 7,
}

/**
 * Extract section titles and levels from LaTeX source lines.
 * Returns sorted array of { title, level, from }.
 */
function extractSectionsFromLines(lines) {
  const sections = []
  const fullText = lines.join('\n')

  // Calculate line offsets for character positions
  const lineOffsets = []
  let offset = 0
  for (const line of lines) {
    lineOffsets.push(offset)
    offset += line.length + 1 // +1 for newline
  }

  // Use regex to find all section commands
  let match
  while ((match = SECTION_REGEX.exec(fullText)) !== null) {
    const cmdType = match[1]
    const level = SECTION_LEVEL_MAP[cmdType] || 99
    const braceStart = match.index + match[0].length

    // Extract title by matching braces
    let depth = 1
    let i = braceStart
    while (i < fullText.length && depth > 0) {
      if (fullText[i] === '{') depth++
      else if (fullText[i] === '}') depth--
      i++
    }

    if (depth === 0) {
      const title = fullText.slice(braceStart, i - 1).trim()
      if (title) {
        sections.push({
          title,
          level,
          from: match.index,
        })
      }
    }
  }

  return sections
}

/**
 * Parse \input{} and \include{} commands to determine compilation order.
 * Returns ordered list of file paths relative to root doc directory.
 */
function getLineStart(text, index) {
  return text.lastIndexOf('\n', Math.max(0, index - 1)) + 1
}

function getLineEnd(text, index) {
  const nextLineBreak = text.indexOf('\n', index)
  return nextLineBreak === -1 ? text.length : nextLineBreak
}

function stripLatexComment(line) {
  for (let index = 0; index < line.length; index++) {
    if (line[index] !== '%') {
      continue
    }

    let backslashCount = 0
    for (let cursor = index - 1; cursor >= 0 && line[cursor] === '\\'; cursor--) {
      backslashCount += 1
    }

    if (backslashCount % 2 === 0) {
      return line.slice(0, index)
    }
  }

  return line
}

function parseInputOrder(lines) {
  const inputs = []
  const inputRegex =
    /\\(?:input|include)(?![A-Za-z@])\s*(?:\{([^}\n]+)\}|([^\s%]+))/g

  let offset = 0
  for (const line of lines) {
    const searchableLine = stripLatexComment(line)
    inputRegex.lastIndex = 0

    let match
    while ((match = inputRegex.exec(searchableLine)) !== null) {
      const filePath = (match[1] ?? match[2] ?? '').trim()
      if (!filePath) {
        continue
      }

      inputs.push({
        filePath,
        from: offset,
        to: offset + line.length,
      })
    }

    offset += line.length + 1
  }

  return inputs
}

/**
 * Build compilation-ordered list of docs by following \input/\include from root.
 */
function buildCompilationOrder(allDocs, rootDocPath) {
  const ordered = []
  const visited = new Set()
  const allDocPaths = Object.keys(allDocs)

  function resolveDocPathKey(candidatePath) {
    const normalizedCandidate = path.posix.normalize(candidatePath)
    const variants = new Set([
      normalizedCandidate,
      normalizedCandidate.startsWith('/')
        ? normalizedCandidate.slice(1)
        : normalizedCandidate,
      normalizedCandidate.startsWith('/')
        ? normalizedCandidate
        : `/${normalizedCandidate}`,
    ])

    for (const variant of variants) {
      if (allDocs[variant]) {
        return variant
      }
    }

    return (
      allDocPaths.find(docPath => path.posix.normalize(docPath) === normalizedCandidate) ??
      null
    )
  }

  function visit(docPath, inclusion = null) {
    const resolvedDocPath = resolveDocPathKey(docPath)
    if (!resolvedDocPath || visited.has(resolvedDocPath)) return
    const doc = allDocs[resolvedDocPath]
    if (!doc) return
    visited.add(resolvedDocPath)
    ordered.push({ path: resolvedDocPath, ...doc, inclusion })

    // Parse \input/\include from this doc
    const dirName = path.posix.dirname(resolvedDocPath)
    const inputs = parseInputOrder(doc.lines)
    for (const input of inputs) {
      // Resolve relative to current doc's directory
      const resolvedPath = path.posix.normalize(path.posix.join(dirName, input.filePath))
      const inclusion = {
        parentPath: resolvedDocPath,
        from: input.from,
        to: input.to,
      }
      const matchedPath =
        resolveDocPathKey(resolvedPath) ??
        (!resolvedPath.toLowerCase().endsWith('.tex')
          ? resolveDocPathKey(`${resolvedPath}.tex`)
          : null)

      if (matchedPath && matchedPath === resolveDocPathKey(resolvedPath)) {
        visit(resolvedPath, inclusion)
        continue
      }

      if (matchedPath && !resolvedPath.toLowerCase().endsWith('.tex')) {
        visit(`${resolvedPath}.tex`, inclusion)
      }
    }
  }

  // Start from root
  visit(rootDocPath)

  // Add any remaining .tex docs not reached via \input/\include
  for (const [docPath, doc] of Object.entries(allDocs)) {
    if (!visited.has(docPath) && docPath.endsWith('.tex')) {
      visited.add(docPath)
      ordered.push({ path: docPath, ...doc })
    }
  }

  return ordered
}

async function getDocStructures(req, res, next) {
  try {
    const { project_id } = req.params

    // Get all docs with content
    const allDocs = await ProjectEntityHandler.promises.getAllDocs(project_id)

    // Get project to find root doc
    const project = await ProjectGetter.promises.getProject(project_id, {
      rootDoc_id: 1,
      rootFolder: 1,
    })

    // Find root doc path
    let rootDocPath = null
    if (project?.rootDoc_id) {
      const rootDocIdStr = project.rootDoc_id.toString()
      for (const [docPath, doc] of Object.entries(allDocs)) {
        if (doc._id.toString() === rootDocIdStr) {
          rootDocPath = docPath
          break
        }
      }
    }

    // If no root doc found, use first .tex file
    if (!rootDocPath) {
      rootDocPath = Object.keys(allDocs).find(p => p.endsWith('.tex')) || Object.keys(allDocs)[0]
    }

    // Build compilation order
    const orderedDocs = buildCompilationOrder(allDocs, rootDocPath)

    // Return docs with content for frontend Lezer parsing
    const docs = orderedDocs
      .filter(
        doc =>
          doc.path.endsWith('.tex') ||
          Boolean(doc.inclusion) ||
          doc.path === rootDocPath
      )
      .map(doc => ({
        docId: doc._id.toString(),
        name: doc.name,
        path: doc.path,
        content: doc.lines.join('\n'),
        includedByDocId: doc.inclusion
          ? allDocs[doc.inclusion.parentPath]?._id?.toString() ?? null
          : null,
        includeCommandFrom: doc.inclusion?.from,
        includeCommandTo: doc.inclusion?.to,
      }))

    res.json({ docs })
  } catch (error) {
    console.error('[SchemaPanelController] getDocStructures error:', error)
    next(error)
  }
}

export default {
  getSummaries: expressify(getSummaries),
  getProjectSummaries: expressify(getProjectSummaries),
  getDocStructures: expressify(getDocStructures),
  updateSummary: expressify(updateSummary),
  updateSyncStatus: expressify(updateSyncStatus),
  deleteSummary: expressify(deleteSummary),
  deleteProjectSummaries: expressify(deleteProjectSummaries),
  generateSummary: expressify(generateSummary),
  generateSummaryStream,
  generateDocument: expressify(generateDocument),
  generateDocumentStream,
}
