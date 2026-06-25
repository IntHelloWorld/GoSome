import { agentFixableError, ERROR_TYPE } from './agent-errors'

export interface ParsedPatch {
  oldText: string
  newText: string
}

export interface AppliedPatch {
  nextText: string
  from: number
  to: number
  insert: string
  beforeText: string
  afterText: string
}

interface ParsedHunk extends ParsedPatch {
  oldStart?: number
  oldCount?: number
}

function parseHunkHeader(
  line: string
): Pick<ParsedHunk, 'oldStart' | 'oldCount'> {
  const match = line.match(/^@@ -(\d+)(?:,(\d+))? \+\d+(?:,\d+)? @@/)
  return match
    ? {
        oldStart: Number(match[1]),
        oldCount: match[2] === undefined ? 1 : Number(match[2]),
      }
    : {}
}

function getLineOffset(text: string, lineNumber: number) {
  if (lineNumber <= 1) {
    return 0
  }

  let offset = 0
  for (let line = 1; line < lineNumber; line += 1) {
    const nextLineBreak = text.indexOf('\n', offset)
    if (nextLineBreak === -1) {
      if (line === lineNumber - 1) {
        return text.length
      }
      throw agentFixableError(
        ERROR_TYPE.INVALID_PATCH,
        'Patch insertion line is outside the current document.'
      )
    }
    offset = nextLineBreak + 1
  }
  return offset
}

function getLineEndOffset(text: string, lineNumber: number) {
  if (lineNumber <= 0) {
    return 0
  }

  const lineStart = getLineOffset(text, lineNumber)
  const nextLineBreak = text.indexOf('\n', lineStart)
  return nextLineBreak === -1 ? text.length : nextLineBreak + 1
}

function textMatchesAt(text: string, offset: number, value: string) {
  return text.slice(offset, offset + value.length) === value
}

function countLineBreaks(value: string) {
  return value.split('\n').length - 1
}

function parseUnifiedPatchHunks(diff: string): ParsedHunk[] {
  const hunks: ParsedHunk[] = []
  let current: ParsedHunk | null = null
  let oldLines: string[] = []
  let newLines: string[] = []

  const finishHunk = () => {
    if (!current) {
      return
    }

    current.oldText = oldLines.join('\n')
    current.newText = newLines.join('\n')
    hunks.push(current)
    current = null
    oldLines = []
    newLines = []
  }

  for (const line of diff.replace(/\r\n/g, '\n').split('\n')) {
    if (!line || line.startsWith('---') || line.startsWith('+++')) {
      continue
    }

    if (line.startsWith('@@')) {
      finishHunk()
      const header = parseHunkHeader(line)
      current = {
        oldStart: header.oldStart,
        oldCount: header.oldCount,
        oldText: '',
        newText: '',
      }
      continue
    }

    if (!current) {
      current = { oldText: '', newText: '' }
    }

    const prefix = line[0]
    const content = line.slice(1)
    if (prefix === '-') {
      oldLines.push(content)
    } else if (prefix === '+') {
      newLines.push(content)
    } else if (prefix === ' ') {
      oldLines.push(content)
      newLines.push(content)
    }
  }

  finishHunk()
  return hunks
}

export function parseUnifiedPatch(diff: string): ParsedPatch {
  const hunks = parseUnifiedPatchHunks(diff)
  return {
    oldText: hunks.map(hunk => hunk.oldText).join('\n'),
    newText: hunks.map(hunk => hunk.newText).join('\n'),
  }
}

export function applyUnifiedPatchToText(
  text: string,
  diff: string
): AppliedPatch {
  const hunks = parseUnifiedPatchHunks(diff)
  if (!hunks.length) {
    throw agentFixableError(
      ERROR_TYPE.INVALID_PATCH,
      'Patch does not contain any changes.'
    )
  }

  let nextText = text
  let from = -1
  let to = -1
  let delta = 0
  const beforeParts: string[] = []
  const afterParts: string[] = []

  for (const hunk of hunks) {
    let index: number
    if (hunk.oldText) {
      if (hunk.oldStart !== undefined) {
        const lineIndex = getLineOffset(nextText, hunk.oldStart + delta)
        if (!textMatchesAt(nextText, lineIndex, hunk.oldText)) {
          throw agentFixableError(
            ERROR_TYPE.PATCH_CONTEXT_MISSING,
            'Patch context was not found at the specified line in the current document.'
          )
        }
        index = lineIndex
      } else {
        index = nextText.indexOf(hunk.oldText)
      }
      if (index === -1) {
        throw agentFixableError(
          ERROR_TYPE.PATCH_CONTEXT_MISSING,
          'Patch context was not found in the current document.'
        )
      }

      if (
        hunk.oldStart === undefined &&
        nextText.indexOf(hunk.oldText, index + 1) !== -1
      ) {
        throw agentFixableError(
          ERROR_TYPE.PATCH_AMBIGUOUS,
          'Patch context is ambiguous in the current document.'
        )
      }
    } else {
      if (hunk.oldStart === undefined) {
        throw agentFixableError(
          ERROR_TYPE.INVALID_PATCH,
          'Patch insertion does not include a line location.'
        )
      }
      index =
        hunk.oldCount === 0
          ? getLineEndOffset(nextText, hunk.oldStart + delta)
          : getLineOffset(nextText, hunk.oldStart + delta)
    }

    const hunkTo = index + hunk.oldText.length
    nextText =
      nextText.slice(0, index) + hunk.newText + nextText.slice(hunkTo)
    from = from === -1 ? index : Math.min(from, index)
    to = Math.max(to, hunkTo)
    delta += countLineBreaks(hunk.newText) - countLineBreaks(hunk.oldText)
    beforeParts.push(hunk.oldText)
    afterParts.push(hunk.newText)
  }

  const beforeText = beforeParts.join('\n')
  const afterText = afterParts.join('\n')
  return {
    nextText,
    from,
    to,
    insert: afterText,
    beforeText,
    afterText,
  }
}
