export function normalizeComposerIncludeProjectPath(projectPath: string) {
  const parts: string[] = []
  for (const part of projectPath.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') {
      continue
    }
    if (part === '..') {
      parts.pop()
      continue
    }
    parts.push(part)
  }
  return parts.join('/')
}

function dirname(projectPath: string) {
  const parts = normalizeComposerIncludeProjectPath(projectPath).split('/')
  parts.pop()
  return parts.join('/')
}

function basename(projectPath: string) {
  const parts = normalizeComposerIncludeProjectPath(projectPath).split('/')
  return parts[parts.length - 1] ?? ''
}

function relativePath(fromDirectory: string, toPath: string) {
  const fromParts = normalizeComposerIncludeProjectPath(fromDirectory)
    .split('/')
    .filter(Boolean)
  const toParts = normalizeComposerIncludeProjectPath(toPath)
    .split('/')
    .filter(Boolean)
  let commonLength = 0

  while (
    commonLength < fromParts.length &&
    commonLength < toParts.length &&
    fromParts[commonLength] === toParts[commonLength]
  ) {
    commonLength += 1
  }

  return [
    ...Array.from({ length: fromParts.length - commonLength }, () => '..'),
    ...toParts.slice(commonLength),
  ].join('/')
}

export function getComposerIncludePath(params: {
  projectPath: string
  hostPath?: string | null
}) {
  const projectPath = normalizeComposerIncludeProjectPath(params.projectPath)
  const hostPath = params.hostPath
    ? normalizeComposerIncludeProjectPath(params.hostPath)
    : ''
  if (!hostPath) {
    return projectPath
  }

  const relative = relativePath(dirname(hostPath), projectPath)
  return relative || basename(projectPath)
}
