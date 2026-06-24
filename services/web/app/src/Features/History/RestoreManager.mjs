import Settings from '@overleaf/settings'
import Path from 'node:path'
import FileWriter from '../../infrastructure/FileWriter.mjs'
import Metrics from '../../infrastructure/Metrics.mjs'
import FileSystemImportManager from '../Uploads/FileSystemImportManager.mjs'
import FileTypeManager from '../Uploads/FileTypeManager.mjs'
import EditorController from '../Editor/EditorController.mjs'
import Errors from '../Errors/Errors.js'
import moment from 'moment'
import { callbackifyAll } from '@overleaf/promise-utils'
import ProjectLocator from '../Project/ProjectLocator.mjs'
import DocumentUpdaterHandler from '../DocumentUpdater/DocumentUpdaterHandler.mjs'
import ChatApiHandler from '../Chat/ChatApiHandler.mjs'
import DocstoreManager from '../Docstore/DocstoreManager.mjs'
import logger from '@overleaf/logger'
import EditorRealTimeController from '../Editor/EditorRealTimeController.mjs'
import ChatManager from '../Chat/ChatManager.mjs'
import OError from '@overleaf/o-error'
import ProjectGetter from '../Project/ProjectGetter.mjs'
import ProjectEntityHandler from '../Project/ProjectEntityHandler.mjs'
import HistoryManager from './HistoryManager.mjs'
import { Snapshot, getDocUpdaterCompatibleRanges } from 'overleaf-editor-core'
import { fetchJson } from '@overleaf/fetch-utils'

const PARAGRAPH_MARKER_REGEX =
  /^\s*%\s*para_start@blockid:([A-Za-z][A-Za-z0-9]*)\s*$/gm

async function getCommentThreadIds(projectId) {
  await DocumentUpdaterHandler.promises.flushProjectToMongo(projectId)
  const raw = await DocstoreManager.promises.getCommentThreadIds(projectId)
  return new Map(Object.entries(raw).map(([doc, ids]) => [doc, new Set(ids)]))
}

function getParagraphIdsFromSnapshotFile(snapshotFile) {
  if (!snapshotFile?.isEditable()) {
    return []
  }

  const content = snapshotFile.getContent({ filterTrackedDeletes: true })
  return Array.from(content.matchAll(PARAGRAPH_MARKER_REGEX), match => match[1])
}

function getParagraphIdsFromLines(lines) {
  const content = lines.join('\n')
  return Array.from(content.matchAll(PARAGRAPH_MARKER_REGEX), match => match[1])
}

function summariesEqual(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null)
}

function getProjectHistorySummaryUrl(projectId, paragraphId) {
  return `${Settings.apis.project_history.url}/project/${projectId}/summaries/${paragraphId}`
}

function getProjectHistorySummariesUrl(projectId) {
  return `${Settings.apis.project_history.url}/project/${projectId}/summaries`
}

function getProjectHistorySummarySnapshotUrl(projectId, version) {
  return `${Settings.apis.project_history.url}/project/${projectId}/summaries/version/${version}`
}

function summariesByParagraphId(summaries) {
  return Object.fromEntries(
    summaries.map(summary => [summary.paragraphId, summary])
  )
}

async function getCurrentSummarySnapshot(projectId) {
  const { summaries } = await fetchJson(getProjectHistorySummariesUrl(projectId))
  return summariesByParagraphId(summaries)
}

async function getSummarySnapshotAtVersion(projectId, version) {
  const { summaries } = await fetchJson(
    getProjectHistorySummarySnapshotUrl(projectId, version)
  )
  return summaries
}

async function restoreSummarySnapshot(
  projectId,
  currentSummaries,
  targetSummaries,
  restoredParagraphIds,
  origin,
  userId
) {
  for (const paragraphId of Object.keys(targetSummaries)) {
    if (!restoredParagraphIds.has(paragraphId)) {
      throw new OError('summary paragraph not found in restored source', {
        projectId,
        paragraphId,
      })
    }
  }

  for (const paragraphId of Object.keys(currentSummaries)) {
    if (!targetSummaries[paragraphId]) {
      await fetchJson(getProjectHistorySummaryUrl(projectId, paragraphId), {
        method: 'DELETE',
        json: { origin, user_id: userId },
      })
    }
  }

  for (const [paragraphId, summary] of Object.entries(targetSummaries)) {
    if (!summariesEqual(summary, currentSummaries[paragraphId])) {
      await fetchJson(getProjectHistorySummaryUrl(projectId, paragraphId), {
        method: 'PUT',
        json: { ...summary, origin, user_id: userId },
      })
    }
  }
}

async function restorePartialSummarySnapshot(
  projectId,
  currentSummaries,
  targetSummaries,
  affectedParagraphIds,
  origin,
  userId
) {
  for (const paragraphId of affectedParagraphIds) {
    const targetSummary = targetSummaries[paragraphId]
    const currentSummary = currentSummaries[paragraphId]

    if (!targetSummary) {
      if (currentSummary) {
        await fetchJson(getProjectHistorySummaryUrl(projectId, paragraphId), {
          method: 'DELETE',
          json: { origin, user_id: userId },
        })
      }
      continue
    }

    if (!summariesEqual(targetSummary, currentSummary)) {
      await fetchJson(getProjectHistorySummaryUrl(projectId, paragraphId), {
        method: 'PUT',
        json: { ...targetSummary, origin, user_id: userId },
      })
    }
  }
}

function normalizePathname(pathname) {
  return pathname.replace(/^\//, '')
}

function normalizePathnames(pathnames) {
  return Array.from(
    new Set(
      pathnames
        .filter(pathname => typeof pathname === 'string' && pathname.length > 0)
        .map(normalizePathname)
    )
  )
}

function getParentPathnames(pathname) {
  const parts = normalizePathname(pathname).split('/').filter(Boolean)
  const pathnames = []
  for (let index = 1; index < parts.length; index += 1) {
    pathnames.push(parts.slice(0, index).join('/'))
  }
  return pathnames
}

function getTargetEntityPathnames(filePathnames) {
  const pathnames = new Set()
  for (const pathname of filePathnames) {
    const normalizedPathname = normalizePathname(pathname)
    pathnames.add(normalizedPathname)
    for (const parentPathname of getParentPathnames(normalizedPathname)) {
      pathnames.add(parentPathname)
    }
  }
  return pathnames
}

function sortForDeletion(pathnames) {
  return [...pathnames].sort((left, right) => {
    const depthDiff = right.split('/').length - left.split('/').length
    return depthDiff || right.length - left.length
  })
}

function isDescendantPath(parentPathname, childPathname) {
  return childPathname.startsWith(`${parentPathname}/`)
}

async function getLiveParagraphIdsForPathnames(projectId, pathnames) {
  const affectedPathnames = new Set(pathnames.map(normalizePathname))
  const docsByPath = await ProjectEntityHandler.promises.getAllDocs(projectId)
  const paragraphIds = new Set()

  for (const [pathname, doc] of Object.entries(docsByPath)) {
    if (!affectedPathnames.has(normalizePathname(pathname))) {
      continue
    }
    for (const paragraphId of getParagraphIdsFromLines(doc.lines)) {
      paragraphIds.add(paragraphId)
    }
  }

  return paragraphIds
}

const RestoreManager = {
  async restoreFileFromV2(userId, projectId, version, pathname) {
    const fsPath = await RestoreManager._writeFileVersionToDisk(
      projectId,
      version,
      pathname
    )
    const basename = Path.basename(pathname)
    let dirname = Path.dirname(pathname)
    if (dirname === '.') {
      // no directory
      dirname = ''
    }
    const parentFolderId = await RestoreManager._findOrCreateFolder(
      projectId,
      dirname,
      userId
    )
    const addEntityWithName = async name =>
      await FileSystemImportManager.promises.addEntity(
        userId,
        projectId,
        parentFolderId,
        name,
        fsPath,
        false
      )
    return await RestoreManager._addEntityWithUniqueName(
      addEntityWithName,
      basename
    )
  },

  async revertFile(userId, projectId, version, pathname, options = {}) {
    const threadIds = await getCommentThreadIds(projectId)

    const snapshotRaw = await HistoryManager.promises.getContentAtVersion(
      projectId,
      version
    )
    const snapshot = Snapshot.fromRaw(snapshotRaw)

    const origin = options.origin ?? {
      kind: 'file-restore',
      path: pathname,
      version,
      timestamp: snapshot.getTimestamp()?.toISOString(),
    }

    return await RestoreManager._revertSingleFile(
      userId,
      projectId,
      version,
      pathname,
      threadIds,
      snapshot,
      { origin }
    )
  },

  /**
   *
   * @param {string} userId
   * @param {string} projectId
   * @param {string} version
   * @param {string} pathname
   * @param {Set<string>} threadIds
   * @param {Snapshot} projectSnapshotAtVersion
   * @param {object} options
   */
  async _revertSingleFile(
    userId,
    projectId,
    version,
    pathname,
    threadIds,
    projectSnapshotAtVersion,
    options = {}
  ) {
    const endTimer = Metrics.revertFileDurationSeconds.startTimer()
    const project = await ProjectGetter.promises.getProject(projectId, {
      overleaf: true,
      rootDoc_id: true,
    })
    const historyRangesSupport = Boolean(
      project?.overleaf?.history?.rangesSupportEnabled
    )
    const historyId = project.overleaf.history.id

    const basename = Path.basename(pathname)
    let dirname = Path.dirname(pathname)
    if (dirname === '.') {
      // root directory
      dirname = '/'
    }
    const parentFolderId = await RestoreManager._findOrCreateFolder(
      projectId,
      dirname,
      userId
    )
    const file = await ProjectLocator.promises
      .findElementByPath({
        project_id: projectId,
        path: pathname,
      })
      .catch(() => null)

    const snapshotFile = projectSnapshotAtVersion.getFile(pathname)
    if (!snapshotFile) {
      throw new OError('file not found in snapshot', {
        projectId,
        version,
        pathname,
      })
    }

    let hadDeletedRootFile = false
    if (file) {
      if (file.type !== 'doc' && file.type !== 'file') {
        throw new OError('unexpected file type', { type: file.type })
      }
      logger.debug(
        { projectId, fileId: file.element._id },
        'deleting entity before reverting it'
      )
      await EditorController.promises.deleteEntity(
        projectId,
        file.element._id,
        file.type,
        options.origin,
        userId
      )

      if (
        file.element._id &&
        project.rootDoc_id &&
        file.element._id.toString() === project.rootDoc_id.toString()
      ) {
        hadDeletedRootFile = true
      }

      threadIds.delete(file.element._id.toString())
    }

    // Look for metadata indicating a linked file.
    const fileMetadata = snapshotFile.getMetadata()
    const isLinkedFile = fileMetadata && 'provider' in fileMetadata

    logger.debug({ fileMetadata }, 'metadata from history')

    if (
      isLinkedFile ||
      !snapshotFile.isEditable() ||
      !FileTypeManager.isEditable(snapshotFile.getContent(), {
        filename: pathname,
      })
    ) {
      const fsPath = await RestoreManager._writeSnapshotFileToDisk(
        historyId,
        snapshotFile
      )
      const newFile = await EditorController.promises.upsertFile(
        projectId,
        parentFolderId,
        basename,
        fsPath,
        fileMetadata,
        options.origin,
        userId
      )

      endTimer({ type: 'file' })
      return {
        _id: newFile._id,
        type: 'file',
      }
    }

    let newRanges = {}
    if (historyRangesSupport) {
      const ranges = getDocUpdaterCompatibleRanges(snapshotFile)

      const documentCommentIds = new Set(
        ranges.comments?.map(({ op: { t } }) => t)
      )
      const commentIdsToDuplicate = Array.from(documentCommentIds).filter(
        id => {
          for (const ids of threadIds.values()) {
            if (ids.has(id)) return true
          }
          return false
        }
      )

      newRanges = { changes: ranges.changes, comments: [] }

      if (commentIdsToDuplicate.length > 0) {
        const { newThreads: newCommentIds } =
          await ChatApiHandler.promises.duplicateCommentThreads(
            projectId,
            commentIdsToDuplicate
          )

        logger.debug({ mapping: newCommentIds }, 'replacing comment threads')

        for (const comment of ranges.comments ?? []) {
          if (
            Object.prototype.hasOwnProperty.call(newCommentIds, comment.op.t)
          ) {
            const result = newCommentIds[comment.op.t]
            if (result.error) {
              // We couldn't duplicate the thread, so we need to delete it from
              // the resulting ranges.
              continue
            }
            // We have a new id for this comment thread
            comment.id = result.duplicateId
            comment.op.t = result.duplicateId
          }
          newRanges.comments.push(comment)
        }
      } else {
        newRanges.comments = ranges.comments
      }

      const newCommentThreadData =
        await ChatApiHandler.promises.generateThreadData(
          projectId,
          newRanges.comments.map(({ op: { t } }) => t)
        )

      // Resolve/reopen threads in chat service to match what is in history
      for (const commentRange of newRanges.comments) {
        const threadData = newCommentThreadData[commentRange.op.t]
        if (!threadData) {
          // comment thread was deleted
          continue
        }

        if (commentRange.op.resolved && threadData.resolved == null) {
          // The history snapshot stores the comment's resolved property as a boolean,
          // but it does not include information about who resolved the comment or the timestamp.
          // Until this is fixed, we will resolve the thread with the current user and the current timestamp.
          await ChatApiHandler.promises.resolveThread(
            projectId,
            commentRange.op.t,
            userId
          )
          threadData.resolved = true
          threadData.resolved_by_user_id = userId
          threadData.resolved_at = new Date().toISOString()
        } else if (!commentRange.op.resolved && threadData.resolved != null) {
          await ChatApiHandler.promises.reopenThread(
            projectId,
            commentRange.op.t
          )
          delete threadData.resolved
          delete threadData.resolved_by_user_id
          delete threadData.resolved_at
        }
      }

      await ChatManager.promises.injectUserInfoIntoThreads(newCommentThreadData)

      // Only keep restored comment ranges that point to a valid thread.
      // The chat service won't have generated thread data for deleted threads.
      newRanges.comments = newRanges.comments.filter(
        comment => newCommentThreadData[comment.op.t] != null
      )

      logger.debug({ newCommentThreadData }, 'emitting new comment threads')
      EditorRealTimeController.emitToRoom(
        projectId,
        'new-comment-threads',
        newCommentThreadData
      )
    }

    const lines = snapshotFile
      .getContent({ filterTrackedDeletes: true })
      .split('\n')

    const { _id } = await EditorController.promises.addDocWithRanges(
      projectId,
      parentFolderId,
      basename,
      lines,
      newRanges,
      options.origin,
      userId
    )

    if (hadDeletedRootFile) {
      await EditorController.promises.setRootDoc(projectId, _id)
    }

    // For revertProject: The next doc that gets reverted will need to duplicate all the threads seen here.
    threadIds.set(
      _id.toString(),
      new Set((newRanges.comments ?? []).map(({ op: { t } }) => t))
    )

    endTimer({ type: 'doc' })
    return {
      _id,
      type: 'doc',
    }
  },

  async _findOrCreateFolder(projectId, dirname, userId) {
    const { lastFolder } = await EditorController.promises.mkdirp(
      projectId,
      dirname,
      userId
    )
    return lastFolder?._id
  },

  async _addEntityWithUniqueName(addEntityWithName, basename) {
    try {
      return await addEntityWithName(basename)
    } catch (error) {
      if (error instanceof Errors.DuplicateNameError) {
        // Duplicate name, so try with a prefix
        const date = moment(new Date()).format('Do MMM YY H:mm:ss')
        // Move extension to the end so the file type is preserved
        const extension = Path.extname(basename)
        basename = Path.basename(basename, extension)
        basename = `${basename} (Restored on ${date})`
        if (extension !== '') {
          basename = `${basename}${extension}`
        }
        return await addEntityWithName(basename)
      } else {
        throw error
      }
    }
  },

  async revertProject(userId, projectId, version, options = {}) {
    const endTimer = Metrics.revertProjectDurationSeconds.startTimer()
    await HistoryManager.promises.flushProject(projectId)
    const snapshotRaw = await HistoryManager.promises.getContentAtVersion(
      projectId,
      version
    )
    const snapshot = Snapshot.fromRaw(snapshotRaw)
    const currentSummaries = await getCurrentSummarySnapshot(projectId)
    const targetSummaries = await getSummarySnapshotAtVersion(projectId, version)

    const pathsAtPastVersion = snapshot.getFilePathnames()

    const timestamp = snapshot.getTimestamp()?.toISOString()
    const origin = options.origin
      ? {
          ...options.origin,
          version,
          timestamp,
        }
      : {
          kind: 'project-restore',
          version,
          timestamp,
    }
    const threadIds = await getCommentThreadIds(projectId)

    const reverted = []
    const paragraphDocIds = new Map()
    for (const pathname of pathsAtPastVersion) {
      const res = await RestoreManager._revertSingleFile(
        userId,
        projectId,
        version,
        pathname,
        threadIds,
        snapshot,
        { origin }
      )

      if (res.type === 'doc') {
        const snapshotFile = snapshot.getFile(pathname)
        for (const paragraphId of getParagraphIdsFromSnapshotFile(snapshotFile)) {
          paragraphDocIds.set(paragraphId, res._id.toString())
        }
      }

      reverted.push({
        id: res._id,
        type: res.type,
        path: pathname,
      })
    }

    const entitiesAtLiveVersion =
      await ProjectEntityHandler.promises.getAllEntities(projectId)

    const trimLeadingSlash = path => path.replace(/^\//, '')

    const pathsAtLiveVersion = entitiesAtLiveVersion.docs
      .map(doc => doc.path)
      .concat(entitiesAtLiveVersion.files.map(file => file.path))
      .map(trimLeadingSlash)

    // Delete files that were not present at the reverted version
    for (const path of pathsAtLiveVersion) {
      if (!pathsAtPastVersion.includes(path)) {
        await EditorController.promises.deleteEntityWithPath(
          projectId,
          path,
          origin,
          userId
        )
      }
    }

    await restoreSummarySnapshot(
      projectId,
      currentSummaries,
      targetSummaries,
      paragraphDocIds,
      origin,
      userId
    )

    endTimer()
    return reverted
  },

  async rollbackAgentUpdate(userId, projectId, version, options = {}) {
    const endTimer = Metrics.revertProjectDurationSeconds.startTimer()
    const affectedPathnames = normalizePathnames(options.affectedPathnames ?? [])
    const affectedPathnameSet = new Set(affectedPathnames)
    const affectedSummaryParagraphIds = new Set(
      (options.affectedSummaryParagraphIds ?? []).filter(
        paragraphId =>
          typeof paragraphId === 'string' && paragraphId.length > 0
      )
    )
    const origin = {
      ...options.origin,
      version,
    }

    await HistoryManager.promises.flushProject(projectId)
    const snapshotRaw = await HistoryManager.promises.getContentAtVersion(
      projectId,
      version
    )
    const snapshot = Snapshot.fromRaw(snapshotRaw)
    const targetFilePathnames = snapshot.getFilePathnames()
    const targetPathnamesByNormalized = new Map(
      targetFilePathnames.map(pathname => [
        normalizePathname(pathname),
        pathname,
      ])
    )
    const pathsAtTargetVersion = getTargetEntityPathnames(targetFilePathnames)

    const currentSummaries = await getCurrentSummarySnapshot(projectId)
    const targetSummaries = await getSummarySnapshotAtVersion(projectId, version)

    const threadIds =
      affectedPathnames.length > 0
        ? await getCommentThreadIds(projectId)
        : new Map()
    const liveParagraphIds = await getLiveParagraphIdsForPathnames(
      projectId,
      affectedPathnames
    )
    for (const paragraphId of liveParagraphIds) {
      affectedSummaryParagraphIds.add(paragraphId)
    }

    for (const pathname of affectedPathnames) {
      const targetPathname = targetPathnamesByNormalized.get(pathname)
      const snapshotFile = targetPathname
        ? snapshot.getFile(targetPathname)
        : null
      for (const paragraphId of getParagraphIdsFromSnapshotFile(snapshotFile)) {
        affectedSummaryParagraphIds.add(paragraphId)
      }
    }

    const entitiesAtLiveVersion =
      await ProjectEntityHandler.promises.getAllEntities(projectId)

    const liveContentPathnames = entitiesAtLiveVersion.docs
      .map(doc => doc.path)
      .concat(entitiesAtLiveVersion.files.map(file => file.path))
      .map(normalizePathname)
    const liveFolderPathnames = new Set(
      entitiesAtLiveVersion.folders.map(folder =>
        normalizePathname(folder.path)
      )
    )
    const pathsAtLiveVersion = new Set(
      liveContentPathnames
        .concat(Array.from(liveFolderPathnames))
        .filter(Boolean)
    )

    const canDeleteLivePathname = pathname => {
      if (!liveFolderPathnames.has(pathname)) {
        return true
      }
      return liveContentPathnames.every(livePathname => {
        return (
          !isDescendantPath(pathname, livePathname) ||
          affectedPathnameSet.has(livePathname)
        )
      })
    }

    const pathnamesToDelete = sortForDeletion(
      affectedPathnames.filter(pathname => {
        return (
          !pathsAtTargetVersion.has(pathname) &&
          pathsAtLiveVersion.has(pathname) &&
          canDeleteLivePathname(pathname)
        )
      })
    )

    const reverted = []
    for (const pathname of affectedPathnames) {
      const targetPathname = targetPathnamesByNormalized.get(pathname)
      if (!targetPathname) {
        continue
      }

      const res = await RestoreManager._revertSingleFile(
        userId,
        projectId,
        version,
        targetPathname,
        threadIds,
        snapshot,
        { origin }
      )

      reverted.push({
        id: res._id,
        type: res.type,
        path: targetPathname,
      })
    }

    for (const pathname of pathnamesToDelete) {
      await EditorController.promises.deleteEntityWithPath(
        projectId,
        pathname,
        origin,
        userId
      )
    }

    await restorePartialSummarySnapshot(
      projectId,
      currentSummaries,
      targetSummaries,
      affectedSummaryParagraphIds,
      origin,
      userId
    )

    endTimer()
    return reverted
  },

  async _writeFileVersionToDisk(projectId, version, pathname) {
    const url = `${
      Settings.apis.project_history.url
    }/project/${projectId}/version/${version}/${encodeURIComponent(pathname)}`
    return await FileWriter.promises.writeUrlToDisk(projectId, url)
  },

  async _writeSnapshotFileToDisk(historyId, file) {
    if (file.isEditable()) {
      return await FileWriter.promises.writeContentToDisk(
        historyId,
        file.getContent()
      )
    } else {
      const hash = file.getHash()
      const { stream } = await HistoryManager.promises.requestBlob(
        historyId,
        hash
      )
      return await FileWriter.promises.writeStreamToDisk(historyId, stream)
    }
  },
}

export default { ...callbackifyAll(RestoreManager), promises: RestoreManager }
