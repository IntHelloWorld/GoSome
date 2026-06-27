---
name: paper-latex-writing
description: Follow practical LaTeX paper-writing conventions for citations, bibliography files, project structure, labels, floats, and template-safe source edits.
---

# Paper LaTeX Writing

This skill defines LaTeX source conventions for academic paper projects. It should not restate general paper-writing ability or decide research content. Use it when writing or editing `.tex` and `.bib` source so the manuscript stays compile-safe, consistent, and easy to maintain.

## Core Conventions

- Follow the existing venue template and nearby source style before introducing a new command, package, directory, or naming pattern.
- Keep manuscript content in `.tex` files, reference metadata in `.bib` files, and generated build artifacts out of source edits.
- Prefer semantic LaTeX commands over visual spacing hacks.
- Do not invent paper claims, results, citation keys, BibTeX entries, datasets, or numbers.
- Do not change `\documentclass`, bibliography style, compiler assumptions, margins, spacing, or venue metadata unless the user explicitly asks.

## Recommended Project Structure

Prefer this structure for new paper projects unless the existing project already uses another clear convention:

```text
main.tex
sections/
  01-introduction.tex
  02-background.tex
  03-approach.tex
  04-evaluation.tex
  05-related-work.tex
  06-conclusion.tex
figures/
tables/
references.bib
```

Structure rules:
- Use `\input{sections/01-introduction}` or the project's existing include style for section files.
- Put reusable large tables in `tables/` only when keeping them inline would make the section source hard to read.
- Put figure assets under `figures/` and reference them with stable relative paths such as `figures/pipeline.pdf`.
- Keep one primary bibliography file unless the project already splits references by domain.

## Content Organization

Paragraph rules:
- In LaTeX source, text separated by one or more blank lines is one paragraph unit. Do not split one logical paragraph with blank lines.
- Use a blank line between consecutive paragraphs.
- Do not use `\\`, `\newline`, or manual spacing commands to create prose paragraphs.
- Keep displayed equations, figures, tables, algorithms, and listings separated from surrounding prose by blank lines when the nearby source style does so.

List rules:
- Treat `itemize`, `enumerate`, and `description` environments as part of paragraph-level content when they elaborate the preceding sentence or claim.
- A list can directly follow its lead-in sentence without an intervening blank line:

```latex
The method has three stages:
\begin{itemize}
  \item Extract candidate claims from the manuscript.
  \item Ground each claim in project evidence.
  \item Revise unsupported claims before submission.
\end{itemize}
```

- A list can be followed directly by continuation prose when the continuation belongs to the same paragraph-level discussion.
- Insert blank lines around a list only when the list is a standalone block between separate paragraphs, or when the existing source style consistently does so.

Section rules:
- Do not leave a sectioning command directly attached to paragraph text on the previous or next line.
- Put a blank line after each sectioning command before the first paragraph:
- Apply the same spacing convention to `\section`, `\subsection`, `\subsubsection`, and unnumbered variants.
- Keep labels for sections immediately after the sectioning command when the project uses section labels:

```latex
\subsection{Threat Model}
\label{sec:threat-model}

We consider an attacker who...
```


## Citations And Bibliography

Citation rules:
- Use nonbreaking spaces before citation commands in prose: `prior work~\cite{key}`.
- Prefer `~\cite{...}` for parenthetical citations unless the project consistently uses another citation command such as `\citep`, `\citet`, `\autocite`, or venue-specific commands.
- Keep citation commands attached to the claim they support; avoid citation-only sentences and citation-only paragraphs.
- Do not invent citation keys. Search existing `.bib` files before adding or changing a key.
- Store source metadata in `.bib` files, not as manually formatted bibliography text in `.tex`.
- When adding a BibTeX entry, include the required fields for the entry type and preserve the `.bib` file's existing key style.
- Group multiple citations in one command when they support the same claim: `~\cite{key1,key2,key3}`.
- Place citations before sentence punctuation when that is the project's existing style; otherwise keep the local style consistent.

Bibliography rules:
- Use the bibliography mechanism already present in the project: BibTeX, BibLaTeX, or template-provided commands.
- Do not change `\bibliographystyle`, `\bibliography`, `\addbibresource`, or `\printbibliography` unless the user asks or the current project is incomplete.
- If creating a new BibTeX-backed paper, use `references.bib` and include it from `main.tex`.

## Labels And Cross-References

Use stable label prefixes:

```text
sec:    sections
fig:    figures
tab:    tables
eq:     equations
alg:    algorithms
lst:    listings
app:    appendices
```

Reference rules:
- Use nonbreaking spaces before references: `Section~\ref{sec:approach}`, `Figure~\ref{fig:pipeline}`, `Table~\ref{tab:results}`, `Equation~\ref{eq:objective}`.
- Use `\eqref{...}` for equations when the project already uses it consistently.
- Keep `\label` after `\caption` for figures and tables.
- Do not rename labels casually. If a label changes, update every reference in the project.
- Use `\autoref`, `\Cref`, or `\cref` only when the project already uses `hyperref` or `cleveref` in that style.

## Figures And Tables

Figure conventions:
- Use `\begin{figure}[t]` for single-column conference figures by default.
- Use `\begin{figure*}[t]` only for figures that need both columns.
- Use `width=\linewidth` inside single-column floats and `width=\textwidth` inside two-column floats.
- Prefer vector assets such as `.pdf` for diagrams and `.png` for screenshots.
- Reference each figure in prose before or near the float.

Table conventions:
- Use `\begin{table}[t]` for standard conference tables.
- Use `booktabs` style (`\toprule`, `\midrule`, `\bottomrule`) when the package is already available or appropriate to add.
- Do not use vertical rules with `booktabs`.
- Put the table caption before the label.
- Prefer column design and concise headings before using `\resizebox`.
- Use `table*` for genuinely wide tables before shrinking text.

## Equations, Algorithms, And Listings

- Number only equations that are referenced later.
- Define symbols near the equation where they first appear.
- Use the algorithm package already present in the project; do not mix `algorithmic`, `algorithmicx`, `algpseudocode`, and venue-specific environments without a reason.
- Use code listing packages already present in the project. Do not introduce `minted` unless shell escape is already supported.
- Keep algorithm, listing, and equation names consistent with prose and captions.

## Package Discipline

- Inspect the preamble before adding any package.
- Add each package once.
- Prefer packages already used by the template or project.
- Keep `hyperref` and `cleveref` ordering consistent with the template.
- Do not add heavy packages for small formatting issues.
- Do not add `[H]` float placement support or force local placement unless the user explicitly asks.

## Layout Safety

- Prefer `[t]` or `[tb]` float placement in conference papers.
- Avoid `[h]` and `[H]` unless the user asks for strict local placement.
- Avoid negative `\vspace` and `\hspace` as routine fixes.
- Do not modify margins, font size, line spacing, or bibliography style to make content fit.
- Preserve venue-required comments, copyright blocks, anonymity settings, author metadata, and class options.

## Editing Workflow

- Read the exact source region before editing commands, labels, references, floats, or bibliography declarations.
- Make the smallest coherent patch that matches nearby style.
- Composer marker comments such as `% para_end@blockid:para1` are inserted by the system. Do not add them when inserting new source content, but when deleting any complete Composer block content, including section, paragraph, include, or other block content, delete the marker comments that belong to the removed block content.
- When a source edit deletes an entire paragraph, do not update that deleted paragraph's Composer summary; the paragraph block deletion removes its summary.
- When adding a figure, table, equation, algorithm, listing, or citation, also add or update the nearby prose reference when the user asks for a complete insertion.
- When adding a new citation source, edit the relevant `.bib` file instead of embedding bibliography text in `.tex`.
- After changing labels or citation keys, update all affected references.
