export const jsonResponseInstruction = `
Use the provided tools when you need project context or summary edits.
Use the apply_patch tool for LaTeX source edits.
Use OpenAI apply_patch V4A diffs: headerless hunks starting with @@ followed by context lines, - removed lines, and + added lines. For insert-only edits, include enough unchanged context lines around the insertion point.
For edits that mention a line number, first call readSource with numbered=true for the target blockIds and use numberedSource before emitting apply_patch.

For final text, return only JSON with this shape:
{
  "message": "short user-facing explanation",
  "final": false
}

Set final=true when no more tools are needed.
`
