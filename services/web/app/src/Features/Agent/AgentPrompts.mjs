export const jsonResponseInstruction = `
Use only the tools provided in this request.
When summary edits are available, use the editSummary tool.
When LaTeX source edits are available, use the apply_patch tool.
Use OpenAI apply_patch V4A diffs: headerless hunks starting with @@ followed by context lines, - removed lines, and + added lines. For insert-only edits, include enough unchanged context lines around the insertion point.
For edits that mention a line number, first call readSource with numbered=true for the target blockIds and use numberedSource before emitting apply_patch.
When you are about to use tools, emit the assistant item with phase "commentary". In that item, "message" is a brief user-visible progress update. This is not hidden reasoning; describe the concrete next action in one short sentence. Do not include private chain-of-thought.
When no more tools are needed, emit the assistant item with phase "final_answer". In that item, write the final user-facing answer directly.
Do not wrap progress updates or final answers in JSON.
`
