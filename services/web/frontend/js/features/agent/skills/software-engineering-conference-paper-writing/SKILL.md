---
name: software-engineering-conference-paper-writing
description: Write and revise software engineering conference papers targeting Research Track. Use when the user mentions ICSE Research Track, software engineering conference writing.
---

# Software Engineering Conference Paper Writing

This skill encodes the structural conventions, narrative patterns, and writing discipline observed in verified software engineering conference papers. It is designed for software engineering papers, particularly those combining LLMs with static/program analysis, vulnerability detection, code graphs, and false-positive mitigation.

## Core Philosophy

Software engineering conference papers share a common expectation: every claim about a system's behavior, performance, or contribution must be tied to evidence. Good papers do not persuade through vocabulary — they persuade through clear problem framing, concrete motivating examples, explicit contribution lists, and results anchored in numbers. When results do not yet exist, the paper must frame contributions as design/method contributions without pretending to have empirical validation.

This means:
- **Problem first**: Always establish a concrete, specific gap before describing the approach. Generic "prior work is insufficient" is not enough — show exactly what fails through a motivating example.
- **Evidence-bound claims**: Never write "our approach significantly improves" without numbers. Never write "evaluation protocol" as if it were a result. Either have results, or frame the paper as a design/method contribution with deferred validation.

## Venue Profile

| Attribute | Software Engineering Conference |
|---|---|
| Review type | Double-anonymous |
| Format | IEEE Conference Proceedings (two-column, 10pt) or ACM Digital Library |
| Page budget | 10 pages + 2 for references (typical) |
| Style | Active voice ("we"), first-person plural, past tense for completed work |
| Contribution level | 3-5 contributions; avoid 7+ item lists |
| Evaluation expectation | Empirical results with RQs, baselines, metrics, and threats; design papers allowed but weaker without results |
| Related Work position | After method or after evaluation; rarely at the beginning |

## Structural Conventions

The structure of a software engineering conference paper commonly follows this section-level outline:

```text
Software Engineering Research Paper
|
|-- Abstract
|-- 1. Introduction
|-- 2. Background / Motivation / Challenges
|-- 3. Approach / Methodology / System Design
|-- 4. Experimental Setup
|-- 5. Evaluation / Results
|-- 6. Related Work
|-- 7. Discussion
`-- 8. Conclusion
```

**Abstract**: Summarize the paper as a compact argument: the problem, the gap, the named approach, the core mechanism, and the main result or pre-results mechanism claim.

**1. Introduction**: Establish why the problem matters, identify the specific missing capability in prior work, introduce the proposed approach, and state 3-5 checkable contributions.

**2. Background / Motivation / Challenges**: Give readers the domain context needed to understand the problem, develop a running example, and convert concrete challenges into design requirements.

**3. Approach / Methodology / System Design**: Explain how the proposed method works, including its inputs, outputs, stages, intermediate artifacts, and the way each component addresses the stated challenges.

**4. Experimental Setup**: Define the research questions, datasets, baselines, metrics, and implementation details without presenting results.

**5. Evaluation / Results**: Answer each research question with quantitative and qualitative evidence, including tables, figures, ablations, case studies, or error analysis when appropriate.

**6. Related Work**: Position the paper against thematic groups of prior work and make the distinction from the current contribution explicit.

**7. Discussion**: Explain additional analyses, practical limitations, and validity threats that affect how readers should interpret the method and evidence.

**8. Conclusion**: Restate the contributions and evidence-backed takeaway in a bounded closing paragraph without introducing new claims.


## Section-by-Section Deep Dives

### Abstract

Research Track abstracts usually run 150 to 250 words in one paragraph and work best as a compact, self-contained argument. Use the four-part template: Problem → Gap → Approach → Result or Mechanism. For pre-results papers, replace the final result sentence with a concrete mechanism sentence. A strong ICSE abstract often has 5 to 7 sentences:

1. **Problem sentence**: State the software engineering problem and why it matters. Keep it grounded in practice.
2. **Gap sentence**: Explain what current tools, methods, datasets, or evaluations miss.
3. **Approach sentence**: Name the proposed method, study, framework, or benchmark. If the paper has a named system, introduce it here.
4. **Mechanism sentence**: Explain the core technical idea.
5. **Evaluation sentence**: State the evaluation setting (datasets, benchmarks, subject systems, tools, RQs).
6. **Result sentence**: Give the main quantitative or qualitative finding with concrete numbers when available.
7. **Implication sentence**: State what the result means for researchers, tool builders, or practitioners.

**Pre-results**： Skip the evaluation and result sentences.

**Do's**: Use 150-250 words in one paragraph. Make abstract self-contained. Define every acronym. Name the method. Include evaluation scale. Use active voice. Put strongest result near end. Make final sentence about implication.

**Don'ts**: No citations. No undefined acronyms. No broad opening ("Software is everywhere"). No vague result language ("promising", "effective"). No listing all contributions mechanically. No claims the paper doesn't prove.

### 1. Introduction

Research Track introductions commonly use 5 to 7 paragraphs:

- **(1 paragraph) Problem and motivation**: Open with a concrete SE problem. Good introductions begin with a real task or failure mode. Avoid generic statements.
- **(1-2 paragraph) Gap**: State the missing capability. A strong gap: current methods can do A, but they fail under condition B, and this matters because B is common.
- **(1-2 paragraph) Named approach**: Introduce the paper's main artifact/study/method by name. State the core idea.
- **(1 paragraph) Experimentation and result preview**: Post-results: headline quantitative result demonstrating advantages of this work. Pre-results: planned evaluation scope.
- **(1 paragraph) Contributions**: Use 3-5 contribution items. Each must be evidence-bound. What counts: new perspective, new method, tool, benchmark, dataset, empirical finding, reproducible artifact, validated improvement. What doesn't count: literature review, background, implementation without evaluation, restating method title.

**Do's**: 5-7 paragraphs. Concrete problem first. Move quickly to gap. Name approach early. 3-5 contributions. Evidence-bound claims. Active voice.

**Don'ts**: No broad software platitudes. No long history of the field. No hiding the approach. No more than 5 contributions. No claiming generality from narrow evidence. No  fancy, custom technical terms when describing the approach.

### 2. Background / Motivation / Challenges

Use this section to deepen the problem. 3 to 5 paragraphs. Should not repeat the Introduction.

- **(1 paragraph) Concrete problem context**: Reframe the problem from a concrete perspective/example. Explain what makes the task difficult in practice. Narrower than Introduction.
- **(2-3 paragraphs) Explicit challenges and proposed solution**: Technical obstacle, concrete manifestation in running example, why naive solutions fail, and proposed solution success.
- **Final paragraph Challenge-to-design bridge**: Map challenge to the proposed design explicitly. Make the Approach section feel inevitable.

**Do's**: Concrete challenges. Running example threaded. Design goal mapping. Measured language ("ground", "check", "support").

**Don'ts**: No restating Introduction. No generic challenges. No challenges method doesn't address. No "proves correctness" claims. No survey-style multiple examples.

### 3. Approach / Methodology / System Design

Explain how the system works. Concrete but not an implementation manual.

**Typical subsections**: 3.1 Overview (full pipeline, input/output, figure). 3.2 Problem Definition. 3.3 Stage 1. 3.4 Stage 2. 3.5 Stage 3. 3.6 Workflow Example (Manifest how the system works with a simple running example).

**Pipeline figure conventions**: Inputs left, outputs right. Descriptive caption. Names match subsection headings.

**Algorithm/pseudocode**: Use for nontrivial control flow, filtering, ranking, iterative loops, checking procedures. Place after overview.

**Terminology rules**: Prefer "ground", "check", "support", "verify against facts". Avoid "prove", "guarantee soundness", "ensure absence", "fully understand", "eliminate hallucinations" unless formally justified.

**Weights/thresholds**: Describe as "implementation heuristics" unless empirically optimized. State when fixed across experiments.

**Page Length Allocation**: Allocate more space to core innovative points, methods, and mechanisms, and appropriately reduce the length of space for existing, common, or general methods.

**Do's**: Explicit stage boundaries. Define every intermediate artifact. Connect design goals to components. Clear input/output. Pipeline figure for multi-stage. Pseudocode/algorithm for for nontrivial workflow. Evidence-bound terminology.

**Don'ts**: No unsupported guarantees. No figure-text name mismatch. No undefined algorithm artifacts.

### 4. Experimental Setup

Use this section to describe experimental settings and the research questions design. Avoid presenting results here.

**Pre-results**: When experimental data is not available, this section may only propose the experimental design: RQs, planned datasets or selection criteria, intended baselines, metrics, protocol, and implementation details. Do not include concrete dataset counts, measured values, result tables, or claims about expected performance unless the user provides them.

- **Research Questions (RQs)**: 3-5 explicit question items. Each RQ should map to one main claim and be answerable with the planned evaluation. Avoid vague or unmeasurable questions. Common research questions are usually related to efficacy evaluation, ablation experiments, sensitivity analysis, user studies, runtime analysis, etc.
- **Datasets/benchmarks**: Name, source, size, characteristics. Include text descriptions and a table(if possible) with exact counts.
- **Baselines**: Briefly describe each baseline, including its name, and core mechanisms. Avoid generic "state-of-the-art" or "existing tools" without specifics.
- **Metrics**: Define each metric, its mathematical formula, and its direction (higher is better or lower is better).
- **Implementation details**: State artifacts, versions, seeds, prompts, model names, and configuration choices used by the experimental implementation.

### 5. Evaluation / Results

Subsections are organized by research question. For each RQ, prove central claims with Qualitative analysis and quantitative evidence.

**Pre-results**: When results aren't ready, this section may only describe the intended analysis plan: how each RQ will be answered, what comparisons or ablations should be run, and what tables/figures should be filled after experiments complete. Do not include concrete experimental data, measured trends, numerical results, or performance claims.

**Table/figure conventions**: Tables for comparisons, figures for trends. Reference before appearing. Descriptive captions. Bold best value when fair. Report negative results.

**Results analysis protocol**: First, explain the overall trend, then delve into the specific data, followed by an explanation of the underlying principles(i.e., why the proposed approach performs better), and finally, provide a brief answer to the given questions using a latex box. Use numerical evidence rather than simple textual statements. Explanations are required for any outliers.

**Study setup**: For additional study that not include in the Experimental Setup, such as user study or ablation study, describe the setup before the results.

**Do's**: RQs answered explicitly. Numbers in every comparison.

**Don'ts**: No improvement claim without baseline+metric+number. No mixed datasets/metrics across baselines. No multi-component ablation without justification. No averages-only reporting. No hiding failures. No invented results.

### 6. Related Work

Position the paper, not survey the field. Place AFTER method or evaluation.

**Subsection structure**: 3-5 thematic groups. Themes should relate to the paper's contribution. 2-3 paragraphs per theme.

**Paragraph structure per theme**: (1) 2-3 sentences describing theme. (2) Synthesize multiple papers, don't list. (3) End with 2-3 sentence distinguishing the current paper from that theme.

**Do's**: 3-5 thematic groups. Theme-first paragraphs. Comparative endings. Specific differences.

**Don'ts**: No implying prior paper studied something it didn't. No generic "our work is different". No attacking prior work.

### 7. Discussion

Provide small-scale additional experimental analysis that the reviewers may concern. Discuss the limitations of the proposed approach and the threats to validity of the evaluation. Suggested subsection structure:
- **Additional analysis**: Additional experimental analysis. For example, case study, cost analysis, apply the proposed approach to other datasets, etc.
- **Limitations**: Limitations of the proposed approach. For example, the proposed approach may not work for certain types of bugs, or the proposed approach may not be applicable to certain programming languages, etc.
- **Threats to Validity**: Discuss the Internal and External Validity of the evaluation in 2 seperate paragraphs, respectively. Internal Validity: Can the effect be attributed to the proposed method? Implementation correctness, baseline fairness, parameter selection, prompt construction, data preprocessing, nondeterminism controls. External Validity: Where do findings generalize? Language, project type, task type, bug class, code size, benchmark source, model family, tool family.

**Pre-results vs post-results**: Pre-results: No additional analysis, design limitations and Threats to Validity regardless of numbers. Post-results: Add additional analysis if needed, tie limitations and threats to actual measured outcomes.

**Do's**: Validity taxonomy. Show understanding of boundaries. Honest but not self-defeating. Connect threat to mitigation.

**Don'ts**: No self-defeating tone. No claimed generality beyond evidence. No hiding data leakage or label noise. No treating exact match as perfect.

### 8. Conclusion

Close the paper with 150-200 words in 1 paragraph. Basically, it's an abbreviation of the intro section.

**Pre-results vs post-results**: Pre-results: skip results. Post-results: Add results using the numbers.

**Do's**: 150-200 words in 1 paragraphs. Confident, precise, bounded tone.

**Don'ts**: No repeating abstract sentences. No new results/interpretations. No overpromising. No vague impact language. No apologizing. No final sentence broader than evidence.

## Writing Style

### Voice and tone
- Use active voice and first-person plural: "we propose," "we evaluate," "we find."
- Past tense for completed work, present tense for design description.
- No passive voice ("the system was designed to...") unless the agent is genuinely irrelevant.

### Claim discipline
- Every quantitative claim must have a number: "improves F1 by 3.2 points" not "improves performance."
- Every comparative claim must name the baseline and metric: "outperforms InferROI on recall" not "outperforms baselines."
- No hedging when claiming what the paper contributes: "In this paper, we present..." not "In this paper, we attempt to..."
- For pre-results papers: describe mechanism, not performance. "FPMAgent grounds competing hypotheses through typed claims" not "FPMAgent achieves higher accuracy."

### Terminology conventions
- Define acronyms on first use: "Hypothesis Validated Claim Graph (HVCG)."
- Be consistent: never use two names for the same component.
- Name the tool/system exactly once and use it throughout (not "our system" / "the framework" / "the tool" interchangeably).

### Table and figure conventions
- Every table and figure must have a descriptive caption that can stand alone.
- All tables and figures must be referenced in the text before they appear.
- Use `\begin{table}[t]` for placement; avoid `[h]` or `[H]`.

## Pre-Results vs Post-Results Rules

### Pre-results draft (no evidence or numbers available)
- **Abstract**: Skip results.
- **Introduction**: Skip results.
- **Experimental Setup**: Provide only suggested experimental design: RQs, planned datasets or selection criteria, intended baselines, metrics, protocol, and implementation details. Keep concise. Do not invent dataset counts, measured values, or completed experimental facts.
- **Evaluation**: Provide only suggested analysis design: which comparisons, ablations, tables, figures, and RQ-answer structure should be added after experiments complete. Do not include concrete experimental data, measured trends, numerical results, or performance claims.
- **Discussion**: No subsection on additional analysis. Focus on design limitations and threats to validity that apply regardless of results.
- **Conclusion**: Skip results.

### Post-results insertion (after the experiments are complete and numbers are available)
- **Abstract**: Update with the results claim.
- **Introduction**: Add a paragraph previewing the main quantitative result and its implication.
- **Experimental Setup**: Update RQs, datasets, baselines, and metrics with actual numbers.
- **Evaluation**: Add RQ-driven results, tables, and answer-to-RQ paragraphs.
- **Discussion**: Add additional analysis if needed. Update limitations and threats to validity with actual measured outcomes.
- **Conclusion**: Update with the results claim.

## Anti-Patterns
- DO NOT Begin a paper with "With the rapid development of..." or "In recent years..."
- Avoid using overly complex words such as "leverage" ,"elucidate", "synergize," when simpler words suffice.
- DO NOT Hedge excessively: "it could potentially be argued that this might possibly indicate..." — qualify appropriately, then commit.
- Present an evaluation protocol as a paper section or contribution.
- DO NOT cite blog, workshop, SEIP, or NIER papers as evidence.
- DO NOT Invent author names, DOI values, page numbers, or venue metadata.
- DO NOT use qualitative-only claims when quantitative evidence is expected.
