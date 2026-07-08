import { FetchError } from '@/infrastructure/fetch-json'

export type AgentErrorRecoverability =
  | 'retryable'
  | 'agent_fixable'
  | 'fatal'
  | 'retry_exhausted'

export interface AgentErrorInfo {
  errorType: string
  recoverability: AgentErrorRecoverability
  message: string
  code?: string
  statusCode?: number
}

export class AgentRuntimeError extends Error {
  errorType: string
  recoverability: AgentErrorRecoverability
  code?: string
  statusCode?: number
  cause?: unknown

  constructor(info: AgentErrorInfo, cause?: unknown) {
    super(info.message)
    this.name = 'AgentRuntimeError'
    this.errorType = info.errorType
    this.recoverability = info.recoverability
    this.code = info.code
    this.statusCode = info.statusCode
    this.cause = cause
  }
}

const ERROR_RECOVERABILITY = {
  RETRYABLE: 'retryable',
  AGENT_FIXABLE: 'agent_fixable',
  FATAL: 'fatal',
  RETRY_EXHAUSTED: 'retry_exhausted',
} as const satisfies Record<string, AgentErrorRecoverability>

const ERROR_TYPE = {
  ABORTED: 'aborted',
  AGENT_SESSION_CONFLICT: 'agent_session_conflict',
  AGENT_STATE_CONFLICT: 'agent_state_conflict',
  BACKGROUND_DOCUMENT_OPEN_FAILED: 'background_document_open_failed',
  DOCUMENT_SAVE_TIMEOUT: 'document_save_timeout',
  DOCUMENT_SNAPSHOT_UNAVAILABLE: 'document_snapshot_unavailable',
  INVALID_PATCH: 'invalid_patch',
  INVALID_TOOL_INPUT: 'invalid_tool_input',
  MODE_NOT_ALLOWED: 'mode_not_allowed',
  PATCH_AMBIGUOUS: 'patch_ambiguous',
  PATCH_CONTEXT_MISSING: 'patch_context_missing',
  REVIEW_CONFLICT: 'review_conflict',
  ROLLBACK_CONFLICT: 'rollback_conflict',
  SUMMARY_VERSION_CONFLICT: 'summary_version_conflict',
  SOURCE_VERSION_CONFLICT: 'source_version_conflict',
  RATE_LIMITED: 'rate_limited',
  SERVER_UNAVAILABLE: 'server_unavailable',
  TARGET_NOT_FOUND: 'target_not_found',
  TEMPORARY_IO_FAILURE: 'temporary_io_failure',
  UNKNOWN_ERROR: 'unknown_error',
} as const

export type AgentErrorType = (typeof ERROR_TYPE)[keyof typeof ERROR_TYPE]

const AGENT_SESSION_ERROR_CODE = {
  SESSION_NOT_OPEN: 'SESSION_NOT_OPEN',
  SESSION_CLIENT_INACTIVE: 'SESSION_CLIENT_INACTIVE',
  SESSION_OWNED_BY_ANOTHER_TAB: 'SESSION_OWNED_BY_ANOTHER_TAB',
  RUN_IN_PROGRESS: 'RUN_IN_PROGRESS',
  STALE_SESSION_STATE: 'STALE_SESSION_STATE',
} as const

type AgentSessionErrorCode =
  (typeof AGENT_SESSION_ERROR_CODE)[keyof typeof AGENT_SESSION_ERROR_CODE]

const SESSION_CONFLICT_CODES = new Set<AgentSessionErrorCode>(
  Object.values(AGENT_SESSION_ERROR_CODE)
)

function isAgentSessionErrorCode(code: string): code is AgentSessionErrorCode {
  return SESSION_CONFLICT_CODES.has(code as AgentSessionErrorCode)
}

type ClassifierContext = {
  error: unknown
  message: string
  code?: string
  statusCode?: number
}

type AgentErrorClassifier = (context: ClassifierContext) => AgentErrorInfo | null

function errorMessage(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : 'Agent operation failed.'
}

function errorCode(error: unknown) {
  if (error instanceof AgentRuntimeError) {
    return error.code
  }

  return typeof (error as { code?: unknown })?.code === 'string'
    ? ((error as { code: string }).code)
    : undefined
}

function statusCode(error: unknown) {
  if (error instanceof AgentRuntimeError) {
    return error.statusCode
  }

  if (error instanceof FetchError) {
    return error.response?.status
  }

  const candidate = (error as { statusCode?: unknown; status?: unknown }) ?? {}
  if (typeof candidate.statusCode === 'number') {
    return candidate.statusCode
  }
  if (typeof candidate.status === 'number') {
    return candidate.status
  }
  return undefined
}

function createErrorInfo(
  context: ClassifierContext,
  values: Pick<AgentErrorInfo, 'errorType' | 'recoverability'>
): AgentErrorInfo {
  return {
    ...values,
    message: context.message,
    code: context.code,
    statusCode: context.statusCode,
  }
}

function isAbortMessage(message: string) {
  return /\babort(?:ed)?\b/i.test(message)
}

const STRUCTURED_ERROR_CLASSIFIERS: readonly AgentErrorClassifier[] = [
  context => {
    if (
      !(context.error instanceof DOMException) ||
      context.error.name !== 'AbortError'
    ) {
      return null
    }

    return createErrorInfo(context, {
      errorType: ERROR_TYPE.ABORTED,
      recoverability: ERROR_RECOVERABILITY.FATAL,
    })
  },
  context => {
    if (!isAbortMessage(context.message)) {
      return null
    }

    return createErrorInfo(context, {
      errorType: ERROR_TYPE.ABORTED,
      recoverability: ERROR_RECOVERABILITY.FATAL,
    })
  },
  context => {
    if (!context.code || !isAgentSessionErrorCode(context.code)) {
      return null
    }

    return createErrorInfo(context, {
      errorType: ERROR_TYPE.AGENT_SESSION_CONFLICT,
      recoverability: ERROR_RECOVERABILITY.FATAL,
    })
  },
  context => {
    if (
      !(context.error instanceof FetchError) ||
      context.error.response?.status !== 409 ||
      context.error.data?.code !== 'version-conflict'
    ) {
      return null
    }

    return {
      errorType: ERROR_TYPE.SUMMARY_VERSION_CONFLICT,
      recoverability: ERROR_RECOVERABILITY.AGENT_FIXABLE,
      message: context.error.data.error || context.message,
      code: context.error.data.code,
      statusCode: context.statusCode,
    }
  },
  context => {
    const status = context.statusCode
    if (status !== 429 && (status === undefined || status < 500)) {
      return null
    }

    return createErrorInfo(context, {
      errorType:
        status === 429 ? ERROR_TYPE.RATE_LIMITED : ERROR_TYPE.SERVER_UNAVAILABLE,
      recoverability: ERROR_RECOVERABILITY.RETRYABLE,
    })
  },
  context => {
    if (
      !(context.error instanceof FetchError) ||
      context.error.response !== undefined
    ) {
      return null
    }

    return createErrorInfo(context, {
      errorType: ERROR_TYPE.TEMPORARY_IO_FAILURE,
      recoverability: ERROR_RECOVERABILITY.RETRYABLE,
    })
  },
  context => {
    if (!(context.error instanceof TypeError)) {
      return null
    }

    return createErrorInfo(context, {
      errorType: ERROR_TYPE.TEMPORARY_IO_FAILURE,
      recoverability: ERROR_RECOVERABILITY.RETRYABLE,
    })
  },
  context => {
    if (
      !(context.error instanceof DOMException) ||
      !['NetworkError', 'TimeoutError'].includes(context.error.name)
    ) {
      return null
    }

    return createErrorInfo(context, {
      errorType: ERROR_TYPE.TEMPORARY_IO_FAILURE,
      recoverability: ERROR_RECOVERABILITY.RETRYABLE,
    })
  },
]

function normalizeRuntimeError(error: AgentRuntimeError): AgentErrorInfo {
  return {
    errorType: error.errorType,
    recoverability: error.recoverability,
    message: error.message,
    code: error.code,
    statusCode: error.statusCode,
  }
}

export function classifyAgentError(error: unknown): AgentErrorInfo {
  if (error instanceof AgentRuntimeError) {
    return normalizeRuntimeError(error)
  }

  const message = errorMessage(error)
  const context: ClassifierContext = {
    error,
    message,
    code: errorCode(error),
    statusCode: statusCode(error),
  }

  for (const classify of STRUCTURED_ERROR_CLASSIFIERS) {
    const info = classify(context)
    if (info) {
      return info
    }
  }

  return createErrorInfo(context, {
    errorType: ERROR_TYPE.UNKNOWN_ERROR,
    recoverability: ERROR_RECOVERABILITY.FATAL,
  })
}

export function toAgentRuntimeError(error: unknown) {
  return new AgentRuntimeError(classifyAgentError(error), error)
}

export function createAgentError(
  errorType: AgentErrorType,
  recoverability: AgentErrorRecoverability,
  message: string
) {
  return new AgentRuntimeError({ errorType, recoverability, message })
}

export function agentFixableError(errorType: AgentErrorType, message: string) {
  return createAgentError(
    errorType,
    ERROR_RECOVERABILITY.AGENT_FIXABLE,
    message
  )
}

export function fatalAgentError(errorType: AgentErrorType, message: string) {
  return createAgentError(errorType, ERROR_RECOVERABILITY.FATAL, message)
}

export function retryableAgentError(errorType: AgentErrorType, message: string) {
  return createAgentError(errorType, ERROR_RECOVERABILITY.RETRYABLE, message)
}

export { ERROR_TYPE }

export function markRetryExhausted(error: unknown) {
  const info = classifyAgentError(error)
  return new AgentRuntimeError(
    {
      ...info,
      recoverability: ERROR_RECOVERABILITY.RETRY_EXHAUSTED,
      message: `Retry attempts exhausted: ${info.message}`,
    },
    error
  )
}

export function buildAgentRunErrorMessage(error: unknown) {
  const info = classifyAgentError(error)

  if (info.errorType === ERROR_TYPE.ABORTED) {
    return 'Agent run cancelled.'
  }

  if (info.code === 'RUN_IN_PROGRESS') {
    return 'Agent is already running in this session. Please wait for the current run to finish before retrying.'
  }

  if (info.recoverability === 'retry_exhausted') {
    return 'Agent run failed after retries.'
  }

  return info.message
}

export function buildAgentToolFailureOutput(
  error: unknown,
  extras: Record<string, unknown> = {}
) {
  const info = classifyAgentError(error)
  return {
    status: 'failed',
    errorType: info.errorType,
    recoverability: info.recoverability,
    message: info.message,
    output: info.message,
    ...extras,
  }
}
