import { postJSON } from '@/infrastructure/fetch-json'
import type {
  AgentOperation,
  ApplyAgentOperationsResponse,
} from '../types/agent'

export function applyAgentOperations(
  projectId: string,
  operations: AgentOperation[],
  clientRunId: string
) {
  return postJSON<ApplyAgentOperationsResponse>(
    `/project/${projectId}/agent/operations/apply`,
    {
      body: {
        clientRunId,
        operations,
      },
    }
  )
}
