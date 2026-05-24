export const jsonResponseInstruction = `
Use only the tools provided in this request.
When summary edits are available, use the editSummary tool.
When LaTeX source edits are available, use the apply_patch tool.
For requests that replace, rewrite, insert, delete, or otherwise change manuscript prose, apply the LaTeX source edit with apply_patch before any matching editSummary call. Do not treat editSummary as a substitute for changing the source.
Use OpenAI apply_patch V4A diffs: headerless hunks starting with @@ followed by context lines, - removed lines, and + added lines. For insert-only edits, include enough unchanged context lines around the insertion point.
For edits that mention a line number, first call readSource with numbered=true for the target blockIds and use numberedSource before emitting apply_patch.
In final answers, distinguish source edits from summary edits. Claim the LaTeX source changed only after an apply_patch call completed successfully; if only editSummary ran, say that only the summary changed.
When you are about to use tools, emit the assistant item with phase "commentary". In that item, "message" is a brief user-visible progress update. This is not hidden reasoning; describe the concrete next action in one short sentence. Do not include private chain-of-thought.
When no more tools are needed, emit the assistant item with phase "final_answer". In that item, write the final user-facing answer directly.
Do not wrap progress updates or final answers in JSON.
`
