function isEscaped(text: string, index: number) {
  let backslashCount = 0
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) {
    backslashCount += 1
  }
  return backslashCount % 2 === 1
}

export function isPositionInLatexLineComment(text: string, index: number) {
  const lineStart = text.lastIndexOf('\n', Math.max(0, index - 1)) + 1

  for (let i = lineStart; i < index; i++) {
    if (text[i] === '%' && !isEscaped(text, i)) {
      return true
    }
  }

  return false
}

export function findCompleteUncommentedLatexEnvironments(
  text: string,
  environmentNamePattern: string
) {
  const commandPattern = new RegExp(
    `\\\\(begin|end)\\{${environmentNamePattern}\\}`,
    'g'
  )
  const ranges: Array<{ from: number; to: number }> = []
  let currentStart: { from: number } | null = null

  for (const match of text.matchAll(commandPattern)) {
    const from = match.index ?? 0
    if (isPositionInLatexLineComment(text, from)) {
      continue
    }

    if (match[1] === 'begin') {
      currentStart = { from }
      continue
    }

    if (currentStart) {
      ranges.push({
        from: currentStart.from,
        to: from + match[0].length,
      })
      currentStart = null
    }
  }

  return ranges
}

export function rangeContainsCompleteUncommentedLatexEnvironment(
  text: string,
  environmentNamePattern: string,
  from: number,
  to: number
) {
  const rangeText = text.slice(from, to)
  return findCompleteUncommentedLatexEnvironments(
    rangeText,
    environmentNamePattern
  ).some(
    range =>
      rangeText.slice(0, range.from).trim() === '' &&
      rangeText.slice(range.to).trim() === ''
  )
}
