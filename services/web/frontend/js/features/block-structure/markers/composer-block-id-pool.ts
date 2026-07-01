export type ComposerShortIdPrefix =
  | 'file'
  | 'sec'
  | 'subsec'
  | 'subsubsec'
  | 'para'
  | 'fig'
  | 'tbl'

const PREFIXES: ComposerShortIdPrefix[] = [
  'file',
  'sec',
  'subsec',
  'subsubsec',
  'para',
  'fig',
  'tbl',
]

const ID_PATTERN = /^(file|sec|subsec|subsubsec|para|fig|tbl)([1-9][0-9]*)$/
let nextComposerPlaceholderId = 1

export interface ComposerShortIdAllocator {
  claim(
    id: string | null | undefined,
    prefix: ComposerShortIdPrefix
  ): string | null
  allocate(prefix: ComposerShortIdPrefix): string
  claimOrAllocate(
    id: string | null | undefined,
    prefix: ComposerShortIdPrefix
  ): string
  reserve(id: string | null | undefined): void
}

export function getComposerShortIdPrefix(id: string) {
  return id.match(ID_PATTERN)?.[1] as ComposerShortIdPrefix | undefined
}

export function isComposerShortIdForPrefix(
  id: string | null | undefined,
  prefix: ComposerShortIdPrefix
) {
  return Boolean(id?.match(ID_PATTERN)?.[1] === prefix)
}

export function createComposerShortIdAllocator(
  initialUsedIds: Iterable<string>
): ComposerShortIdAllocator {
  const used = new Set<string>()
  const usedNumbers = new Map<ComposerShortIdPrefix, Set<number>>(
    PREFIXES.map(prefix => [prefix, new Set<number>()])
  )

  const reserve = (id: string | null | undefined) => {
    if (!id) return
    const match = id.match(ID_PATTERN)
    if (!match || used.has(id)) return

    const prefix = match[1] as ComposerShortIdPrefix
    used.add(id)
    usedNumbers.get(prefix)?.add(Number(match[2]))
  }

  for (const id of initialUsedIds) {
    reserve(id)
  }

  const claim = (id: string | null | undefined, prefix: ComposerShortIdPrefix) => {
    if (!isComposerShortIdForPrefix(id, prefix) || used.has(id!)) {
      return null
    }

    used.add(id!)
    usedNumbers.get(prefix)?.add(Number(id!.slice(prefix.length)))
    return id!
  }

  const allocate = (prefix: ComposerShortIdPrefix) => {
    const numbers = usedNumbers.get(prefix) ?? new Set<number>()
    let nextNumber = 1
    while (numbers.has(nextNumber)) {
      nextNumber += 1
    }

    const id = `${prefix}${nextNumber}`
    numbers.add(nextNumber)
    usedNumbers.set(prefix, numbers)
    used.add(id)
    return id
  }

  return {
    claim,
    allocate,
    claimOrAllocate(id: string | null | undefined, prefix: ComposerShortIdPrefix) {
      return claim(id, prefix) ?? allocate(prefix)
    },
    reserve,
  }
}

export function collectComposerShortIds(values: Iterable<string | null | undefined>) {
  return Array.from(values).filter((value): value is string =>
    Boolean(value && getComposerShortIdPrefix(value))
  )
}

export function createComposerBlockIdPlaceholder() {
  const id = `__composer_id_${nextComposerPlaceholderId}__`
  nextComposerPlaceholderId += 1
  return id
}
