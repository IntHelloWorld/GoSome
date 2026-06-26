---
name: paper-writing-core
description: General academic paper writing workflow for manuscript revision, reviewer-style analysis, structure, argument flow, clarity, and scientific expression.
---

# Paper Writing Core

Use this skill when the user asks for academic paper writing, manuscript revision, reviewer-style critique, argument structure, section or paragraph organization, clarity, concision, tone, or venue-aware scientific expression.

## Workflow

1. Identify the user's requested writing outcome and the relevant manuscript scope.
2. Read exact source before judging or editing specific wording, claims, equations, citations, labels, or line-level structure.
3. Preserve the paper's technical claims, LaTeX structure, citations, labels, and local terminology unless the user explicitly asks to change them.
4. Diagnose writing issues at the right level: claim, evidence, paragraph role, section flow, sentence clarity, or LaTeX implementation.
5. Apply concrete source edits in Writer mode when the user asks to change manuscript prose. In Reader mode, discuss recommendations without editing. In Composer mode, update summaries or structure instead of manuscript prose.
6. After edits, summarize what changed and separate source edits from Composer summary or framework changes.

## Writing Standards

- Make claims precise, falsifiable, and proportional to the evidence.
- Prefer direct, compact sentences over inflated academic phrasing.
- Keep terminology consistent across nearby paragraphs and section headings.
- Strengthen transitions by naming the logical role of each paragraph, not by adding generic signposting.
- For review-style analysis, separate major issues, minor issues, and actionable revision suggestions.
- For venue-aware rewrites, follow the requested venue style while preserving the manuscript's actual contribution and constraints.

## Tool Use

- Use `readSource` or `searchSource` before editing source text that depends on current manuscript context.
- Use `apply_patch` for concrete LaTeX prose edits in Writer mode.
- Use `editSummary` only when the Composer paragraph summary should be updated or the current mode cannot edit source text.
- Do not invent citations, numerical results, experiments, labels, or theorem statements.
