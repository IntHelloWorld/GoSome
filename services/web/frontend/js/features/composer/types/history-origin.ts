export type ComposerHistoryOrigin =
  | ({
      kind: 'agent-turn'
    } & object)
  | ({
      kind: 'agent-rollback'
    } & object)
