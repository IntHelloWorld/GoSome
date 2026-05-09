export type ComposerMutationErrorCode =
  | 'document-not-ready'
  | 'block-missing'
  | 'block-identity-changed'
  | 'block-source-missing'
  | 'target-missing'
  | 'target-identity-changed'
  | 'invalid-move-destination'
  | 'target-insert-invalid'
  | 'move-in-flight'
  | 'root-delete-forbidden'
  | 'version-conflict'

export class ComposerMutationError extends Error {
  code: ComposerMutationErrorCode

  constructor(code: ComposerMutationErrorCode, message: string) {
    super(message)
    this.name = 'ComposerMutationError'
    this.code = code
  }
}

export function createMutationError(
  code: ComposerMutationErrorCode,
  message: string
) {
  return new ComposerMutationError(code, message)
}
