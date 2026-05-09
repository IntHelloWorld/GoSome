export const jsonResponseInstruction = `
Use the provided tools when you need project context or summary edits.
Use the apply_patch tool for LaTeX source edits.

For final text, return only JSON with this shape:
{
  "message": "short user-facing explanation",
  "final": false
}

Set final=true when no more tools are needed.
`
