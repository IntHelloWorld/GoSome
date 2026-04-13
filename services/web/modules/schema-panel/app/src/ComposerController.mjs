import { expressify } from '@overleaf/promise-utils'
import EditorController from '../../../../app/src/Features/Editor/EditorController.mjs'
import SessionManager from '../../../../app/src/Features/Authentication/SessionManager.mjs'

function toDocLines(value) {
  return String(value).replace(/\r\n/g, '\n').split('\n')
}

async function initializeComposer(req, res) {
  const { project_id: projectId } = req.params
  const { composerMarkdown, composerIndex } = req.body || {}
  const userId = SessionManager.getLoggedInUserId(req.session)

  if (typeof composerMarkdown !== 'string' || !composerMarkdown.trim()) {
    return res.status(400).json({ error: 'composerMarkdown is required' })
  }

  if (
    !composerIndex ||
    typeof composerIndex !== 'object' ||
    Array.isArray(composerIndex)
  ) {
    return res.status(400).json({ error: 'composerIndex must be an object' })
  }

  const composerIndexContent = `${JSON.stringify(composerIndex, null, 2)}\n`

  await EditorController.promises.upsertDocWithPath(
    projectId,
    '.wordflow/composer.md',
    toDocLines(composerMarkdown),
    'composer',
    userId
  )

  await EditorController.promises.upsertDocWithPath(
    projectId,
    '.wordflow/composer.index.json',
    toDocLines(composerIndexContent),
    'composer',
    userId
  )

  res.json({
    success: true,
    files: ['.wordflow/composer.md', '.wordflow/composer.index.json'],
  })
}

export default {
  initializeComposer: expressify(initializeComposer),
}
