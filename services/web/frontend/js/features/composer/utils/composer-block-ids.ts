import type { ComposerBlockType } from '../types/composer'

export const COMPOSER_ROOT_BLOCK_ID = 'doc_root'

function encodeIdPart(value: string | number) {
  const raw = String(value)
  const encoded = encodeURIComponent(raw).replace(/%/g, '_')
  return `${raw.length}_${encoded || 'empty'}`
}

export function createComposerBlockId(
  prefix: string,
  ...parts: Array<string | number | undefined | null>
) {
  const normalizedParts = parts.filter(
    (part): part is string | number => part !== undefined && part !== null
  )

  if (normalizedParts.length === 0) {
    return `${prefix}_${encodeIdPart(prefix)}`
  }

  return `${prefix}_${normalizedParts.map(encodeIdPart).join('__')}`
}

export function createComposerTopLevelFileBlockId(docId: string) {
  return createComposerBlockId('file', 'doc', docId)
}

export function createComposerIncludeFileBlockId(params: {
  hostDocId: string
  includeMarkerId: string
  includedDocId: string
}) {
  return createComposerBlockId(
    'file',
    'include',
    params.hostDocId,
    params.includeMarkerId,
    params.includedDocId
  )
}

export function createComposerSectionBlockId(params: {
  fileInstanceId: string
  sectionEntityId: string
}) {
  return createComposerBlockId(
    'section',
    params.fileInstanceId,
    params.sectionEntityId
  )
}

export function createComposerContentBlockId(params: {
  blockType: ComposerBlockType
  fileInstanceId: string
  paragraphId: string
}) {
  return createComposerBlockId(
    params.blockType,
    params.fileInstanceId,
    params.paragraphId
  )
}
