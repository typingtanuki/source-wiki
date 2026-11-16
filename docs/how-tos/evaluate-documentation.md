---

id: "evaluate-documentation"
title: "How to evaluate documentation usefulness"
revision: 2
trailingNewlines: 0
description: "Compare documentation guidance using fixture questions and evidence-based human scoring."
quadrant: how_to
---

# How to evaluate documentation usefulness

## Goal and prerequisites

Compare documentation produced under two versions of the authoring guidance using the repositories in `evaluation/fixtures/`. Use separate clean copies for each run, the same agent and settings, and a reviewer who did not author the documentation. Each fixture contains executable source and a `case.json` answer key. Keep the answer key hidden from the authoring agent and the person answering questions from the generated documentation.

## Produce candidate documentation

1. Copy each fixture into a separate temporary project for each guidance version; exclude `case.json` from those copies. Record the fixture revision, guidance version, agent/model and settings, and any tools or execution failures.
   For example, prepare a clean copy and a question-only file (requires `rsync` and `jq`):

   ```sh
   work=$(mktemp -d)
   rsync -a --exclude=case.json evaluation/fixtures/revision-store/ "$work/revision-store/"
   jq '[.questions[] | {id, question}]' evaluation/fixtures/revision-store/case.json > "$work/questions.json"
   ```

   The fixture copy has no answer key; keep `questions.json` out of the authoring agent context. Repeat with fresh directories for each fixture and guidance version.

2. Ask the authoring agent to document the copied project using the guidance under evaluation. Do not supply questions, expected answers, or the answer key. Preserve each resulting documentation tree independently and label it without revealing which guidance produced it.
3. Give a second person or independent agent the questions from `case.json` and only one resulting documentation tree at a time. Ask them to answer each question, citing the documentation passages used. Do not provide source or expected answers at this stage. Repeat for both candidates and all fixtures.

## Score and compare

After answers are collected, the reviewer opens `case.json` and checks its expected points against the listed source evidence. For each answer, independently score factual accuracy, task completion, failure and boundary coverage, and evidence in the documentation from 0 to 2: 0 means absent or wrong; 1 means partially correct or incomplete; 2 means correct and complete for the applicable expected points. Mark a dimension not applicable, with a reason, rather than inventing a score. Evidence measures whether the answer cites documentation passages that substantiate its claims, not whether it cites source code. Record unsupported claims separately even if other points are correct.

Compare per-question and per-dimension scores between guidance versions, together with reviewer notes and any unsupported claims. Do not collapse missing answers or not-applicable dimensions into perfect scores. Investigate differences against the source evidence; the small fixture set is diagnostic, not a statistically representative benchmark. Preserve run metadata, candidate docs, answers, and score sheets outside the fixture source tree.

## Verify and troubleshoot

Confirm each question was answered from documentation alone and that the reviewer checked every expected point against the fixture source. If the fixture and answer key disagree, correct the fixture or key before comparison and rerun both candidates against the same revision. If authoring or answer generation fails, record the failure rather than omitting that case.
