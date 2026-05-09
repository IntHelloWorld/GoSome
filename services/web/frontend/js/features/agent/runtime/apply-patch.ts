export interface ParsedPatch {
  oldText: string
  newText: string
}

export function parseUnifiedPatch(diff: string): ParsedPatch {
  const oldLines: string[] = []
  const newLines: string[] = []

  for (const line of diff.replace(/\r\n/g, '\n').split('\n')) {
    if (!line || line.startsWith('@@') || line.startsWith('---') || line.startsWith('+++')) {
      continue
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

  return {
    oldText: oldLines.join('\n'),
    newText: newLines.join('\n'),
  }
}

export function applyUnifiedPatchToText(text: string, diff: string) {
  const patch = parseUnifiedPatch(diff)
  if (!patch.oldText) {
    throw new Error('Patch does not contain removable context.')
  }

  const index = text.indexOf(patch.oldText)
  if (index === -1) {
    throw new Error('Patch context was not found in the current document.')
  }

  if (text.indexOf(patch.oldText, index + 1) !== -1) {
    throw new Error('Patch context is ambiguous in the current document.')
  }

  return {
    nextText:
      text.slice(0, index) + patch.newText + text.slice(index + patch.oldText.length),
    from: index,
    to: index + patch.oldText.length,
    insert: patch.newText,
    beforeText: patch.oldText,
    afterText: patch.newText,
  }
}
