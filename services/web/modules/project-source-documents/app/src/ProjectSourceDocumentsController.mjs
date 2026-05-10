import path from 'path'
import { expressify } from '@overleaf/promise-utils'
import DocumentUpdaterHandler from '../../../../app/src/Features/DocumentUpdater/DocumentUpdaterHandler.mjs'
import ProjectEntityHandler from '../../../../app/src/Features/Project/ProjectEntityHandler.mjs'
import ProjectGetter from '../../../../app/src/Features/Project/ProjectGetter.mjs'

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

    const dirName = path.posix.dirname(resolvedDocPath)
    const inputs = parseInputOrder(doc.lines)
    for (const input of inputs) {
      const resolvedPath = path.posix.normalize(
        path.posix.join(dirName, input.filePath)
      )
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

  visit(rootDocPath)

  for (const [docPath, doc] of Object.entries(allDocs)) {
    if (!visited.has(docPath) && docPath.endsWith('.tex')) {
      visited.add(docPath)
      ordered.push({ path: docPath, ...doc })
    }
  }

  return ordered
}

async function getProjectSourceDocuments(req, res, next) {
  try {
    const { project_id } = req.params
    const project =
      await ProjectGetter.promises.getProjectWithoutDocLines(project_id)

    if (!project) {
      return res.sendStatus(404)
    }

    const { docs: projectDocs } =
      ProjectEntityHandler.getAllEntitiesFromProject(project)
    const docs = projectDocs.map(({ path: docPath, doc }) => ({
      docId: doc._id.toString(),
      name: doc.name,
      path: docPath,
    }))
    const rootDocId = project.rootDoc_id?.toString() ?? null
    const rootDoc = rootDocId
      ? docs.find(doc => doc.docId === rootDocId) ?? null
      : null
    const fallbackRootDoc =
      rootDoc ??
      docs.find(doc => doc.path.endsWith('.tex')) ??
      docs[0] ??
      null

    res.json({
      rootDocId: fallbackRootDoc?.docId ?? null,
      rootDocPath: fallbackRootDoc?.path ?? null,
      docs,
    })
  } catch (error) {
    console.error(
      '[ProjectSourceDocumentsController] getProjectSourceDocuments error:',
      error
    )
    next(error)
  }
}

async function getProjectSourceDocument(req, res, next) {
  try {
    const { project_id, doc_id } = req.params
    const docPath =
      await ProjectEntityHandler.promises.getDocPathByProjectIdAndDocId(
        project_id,
        doc_id
      )
    const doc = await DocumentUpdaterHandler.promises.getDocument(
      project_id,
      doc_id,
      -1
    )

    res.json({
      doc: {
        docId: doc_id,
        name: path.posix.basename(docPath),
        path: docPath,
        content: doc.lines.join('\n'),
        version: doc.version,
      },
    })
  } catch (error) {
    console.error(
      '[ProjectSourceDocumentsController] getProjectSourceDocument error:',
      error
    )
    next(error)
  }
}

async function getLegacyDocStructures(req, res, next) {
  try {
    const { project_id } = req.params
    const allDocs = await ProjectEntityHandler.promises.getAllDocs(project_id)
    const project = await ProjectGetter.promises.getProject(project_id, {
      rootDoc_id: 1,
      rootFolder: 1,
    })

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

    if (!rootDocPath) {
      rootDocPath =
        Object.keys(allDocs).find(p => p.endsWith('.tex')) ||
        Object.keys(allDocs)[0]
    }

    const orderedDocs = buildCompilationOrder(allDocs, rootDocPath)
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
    console.error(
      '[ProjectSourceDocumentsController] getLegacyDocStructures error:',
      error
    )
    next(error)
  }
}

export default {
  getProjectSourceDocuments: expressify(getProjectSourceDocuments),
  getProjectSourceDocument: expressify(getProjectSourceDocument),
  getLegacyDocStructures: expressify(getLegacyDocStructures),
}
