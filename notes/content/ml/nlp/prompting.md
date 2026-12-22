---
title: Prompting Language Models
aliases:
  - natural-language-processing/prompting
category: Natural Language Processing
tags:
  - language-models
  - prompting
  - nlp
  - llm
date: 2025-03-10
updated: 2026-12-22
authors:
  - elimelt
  - claude-opus-5-5
status: draft
description: Prompting techniques for language models, with small Python templates for few-shot prompting, retrieval-augmented generation, chain of thought, self-ask, and prompt self-improvement.
sources:
  - title: Brown et al. (2020), Language Models are Few-Shot Learners
    url: https://arxiv.org/abs/2005.14165
    type: paper
  - title: Min et al. (2022), Rethinking the Role of Demonstrations - What Makes In-Context Learning Work?
    url: https://arxiv.org/abs/2202.12837
    type: paper
  - title: Ouyang et al. (2022), Training Language Models to Follow Instructions with Human Feedback
    url: https://arxiv.org/abs/2203.02155
    type: paper
  - title: Zheng et al. (2023), Personas in System Prompts Do Not Improve Performances of Large Language Models
    url: https://arxiv.org/abs/2311.10054
    type: paper
  - title: Liu et al. (2023), Lost in the Middle - How Language Models Use Long Contexts
    url: https://arxiv.org/abs/2307.03172
    type: paper
  - title: Lewis et al. (2020), Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks
    url: https://arxiv.org/abs/2005.11401
    type: paper
  - title: Ram et al. (2023), In-Context Retrieval-Augmented Language Models
    url: https://arxiv.org/abs/2302.00083
    type: paper
  - title: Wei et al. (2022), Chain-of-Thought Prompting Elicits Reasoning in Large Language Models
    url: https://arxiv.org/abs/2201.11903
    type: paper
  - title: Kojima et al. (2022), Large Language Models are Zero-Shot Reasoners
    url: https://arxiv.org/abs/2205.11916
    type: paper
  - title: OpenAI, Reasoning best practices
    url: https://developers.openai.com/api/docs/guides/reasoning-best-practices
    type: documentation
  - title: Press et al. (2022), Measuring and Narrowing the Compositionality Gap in Language Models
    url: https://arxiv.org/abs/2210.03350
    type: paper
  - title: Madaan et al. (2023), Self-Refine - Iterative Refinement with Self-Feedback
    url: https://arxiv.org/abs/2303.17651
    type: paper
  - title: Pryzant et al. (2023), Automatic Prompt Optimization with "Gradient Descent" and Beam Search
    url: https://arxiv.org/abs/2305.03495
    type: paper
---

Prompting is the specification of a task to a pretrained language model through its input text, without any update to the model's parameters. A prompt can contain instructions, demonstrations of the task, retrieved documents or a request for intermediate reasoning, and each of these patterns can be written as a small Python template that returns the prompt string. How a prompt behaves also depends on how its text is split into tokens ([[ml/nlp/reading/tokenization|tokenization]]).

## Placement, format and demonstrations

[Liu et al. (2023)](https://arxiv.org/abs/2307.03172) moved the document containing the answer through a list of retrieved documents. Accuracy was highest with it at the start or end and lowest in the middle. Although the study varied only the position of evidence, it supports placing documents first and the question after them, near where generation begins.

> [!note]- Lost in the middle, in numbers
> On multi-document question answering with 20 documents, GPT-3.5-Turbo answered 56.1% of questions correctly with no documents (closed book). With the answer document in the middle of the 20, accuracy fell to 53.8%, so the added context lowered accuracy. Repeating the query both before and after the documents nearly removed the position effect on a synthetic key-value lookup task, but changed little on multi-document question answering.

The response format can be specified by examples or by explicit instructions. A base model only continues text, and a pattern set up by examples steers it most directly. Instruction-tuned (chat) models, fine-tuned on demonstrations of instructions being followed and on human preference rankings ([Ouyang et al. 2022](https://arxiv.org/abs/2203.02155)), follow a stated format reliably.

A persona instruction ("You are an expert radiologist") changes tone and vocabulary. Across four model families and 2,410 factual questions, adding one to the system prompt did not improve accuracy ([Zheng et al. 2023](https://arxiv.org/abs/2311.10054)).

Few-shot prompting places demonstrations of the input-output mapping before the real query. From these, large models can perform a task without gradient updates ([Brown et al. 2020](https://arxiv.org/abs/2005.14165)). The demonstrations work mainly by showing the label set, the kind of input and the format. On classification and multiple-choice tasks, randomizing their labels lowered accuracy only slightly ([Min et al. 2022](https://arxiv.org/abs/2202.12837)). Demonstrations should resemble real queries and cover every label.

```python
def few_shot_prompt(instruction, examples, query, persona=None):
    parts = [f"<persona>\n{persona}\n</persona>"] if persona else []
    parts.append(f"<instructions>\n{instruction}\n</instructions>")
    for x, y in examples:
        parts.append(f"<example>\nInput: {x}\nOutput: {y}\n</example>")
    parts.append(f"Input: {query}\nOutput:")
    return "\n\n".join(parts)

few_shot_prompt(
    "Classify the sentiment of the review as positive or negative.",
    [("The battery lasts two days.", "positive"),
     ("It stopped charging after a week.", "negative")],
    "The screen scratches easily.",
)
```

The call returns:

```text
<instructions>
Classify the sentiment of the review as positive or negative.
</instructions>

<example>
Input: The battery lasts two days.
Output: positive
</example>

<example>
Input: It stopped charging after a week.
Output: negative
</example>

Input: The screen scratches easily.
Output:
```

## Retrieval augmented generation

Retrieval-augmented generation retrieves documents relevant to the query and conditions generation on them. The answer then rests on supplied evidence instead of facts memorized in pretraining. [Lewis et al. (2020)](https://arxiv.org/abs/2005.11401) coined the term for a retriever and generator fine-tuned together. In the prompting form the model stays frozen and the passages go into its input. With off-the-shelf retrievers this gives large gains ([Ram et al. 2023](https://arxiv.org/abs/2302.00083)). Numbered passages let each claim cite its evidence.

```python
def rag_prompt(query, passages,
               instruction="Answer using only the passages above and cite them "
                           "by number. If they do not contain the answer, say so."):
    docs = "\n\n".join(f"[{i}] {p}" for i, p in enumerate(passages, 1))
    return f"{docs}\n\nQuestion: {query}\n{instruction}\nAnswer:"
```

## Chain of thought

Chain-of-thought prompting has the model write intermediate reasoning steps before the answer. [Wei et al. (2022)](https://arxiv.org/abs/2201.11903) used few-shot exemplars whose answers spell out the reasoning:

```text
Q: Roger has 5 tennis balls. He buys 2 more cans of tennis balls. Each can
has 3 tennis balls. How many tennis balls does he have now?
A: Roger started with 5 balls. 2 cans of 3 tennis balls each is 6 tennis
balls. 5 + 6 = 11. The answer is 11.
```

With eight such exemplars, PaLM 540B solved 56.9% of GSM8K grade-school math problems, against 17.9% with answer-only exemplars. The gain appeared only from roughly 100B parameters. Most models under 10B did worse with chain of thought, writing fluent but illogical chains.

[Kojima et al. (2022)](https://arxiv.org/abs/2205.11916) dropped the exemplars. Ending the prompt with "A: Let's think step by step." raised GSM8K accuracy for text-davinci-002 from 10.4% to 40.7%. A second call appends the generated reasoning and a trigger such as "Therefore, the answer (arabic numerals) is" to extract a parseable answer.

Reasoning models are trained to reason before answering and do not need the instruction. For them it can lower performance ([OpenAI](https://developers.openai.com/api/docs/guides/reasoning-best-practices)).

```python
def few_shot_cot_prompt(problem, exemplars):
    # exemplars: strings in the Q:/A: format above, with worked reasoning
    return "\n\n".join(exemplars) + f"\n\nQ: {problem}\nA:"

def zero_shot_cot_prompt(problem, reasoning=None):
    # First call: reasoning=None. Second call: pass the generated reasoning.
    prompt = f"Q: {problem}\nA: Let's think step by step."
    if reasoning is None:
        return prompt
    return f"{prompt} {reasoning}\nTherefore, the answer (arabic numerals) is"
```

## Self-ask

Self-ask prompting has the model split a compositional question into follow-up questions, answer each and combine the answers. [Press et al. (2022)](https://arxiv.org/abs/2210.03350) proposed it to narrow the compositionality gap. The gap is the fraction of compositional questions answered wrongly although every sub-question is answered correctly, and for GPT-3 it stayed near 40% from 1B to 175B parameters. Few-shot demonstrations teach the format's fixed markers:

```python
SELF_ASK_DEMO = """Question: Who lived longer, Muhammad Ali or Alan Turing?
Are follow up questions needed here: Yes.
Follow up: At what age did Muhammad Ali die?
Intermediate answer: Muhammad Ali died at age 74.
Follow up: At what age did Alan Turing die?
Intermediate answer: Alan Turing died at age 41.
So the final answer is: Muhammad Ali"""

def self_ask_prompt(question, demos=(SELF_ASK_DEMO,)):
    return ("\n\n".join(demos)
            + f"\n\nQuestion: {question}\nAre follow up questions needed here:")
```

The markers give a point at which to call a search engine. Generation stops at `Intermediate answer:`, the follow-up question is searched, and the result is inserted as if the model had written it. `generate` and `search` stand for model and search calls:

```python
def self_ask_with_search(question, generate, search, max_hops=4):
    prompt = self_ask_prompt(question)
    for _ in range(max_hops):
        out = generate(prompt, stop=["Intermediate answer:"])
        prompt += out
        if "So the final answer is:" in out:
            return out.split("So the final answer is:")[-1].strip()
        follow_up = out.split("Follow up:")[-1].strip()
        prompt += f"Intermediate answer: {search(follow_up)}\n"
    return None
```

## Self improvement

In prompt self-improvement, a model critiques a prompt using outputs that missed the goal and then writes a revised prompt. [Pryzant et al. (2023)](https://arxiv.org/abs/2305.03495) treat the critique of a minibatch of errors as a textual gradient and apply it as an edit. A beam search keeps the best-scoring candidates. On four classification tasks this improved an initial prompt by up to 31%. Scoring candidates on a set of examples guards against a revision that fixes one output and breaks others. [Self-Refine](https://arxiv.org/abs/2303.17651) applies the same loop to the output instead of the prompt.

```python
def prompt_critique(prompt, failures):
    # failures: (input, model_output, expected_output) triples the prompt got wrong
    shown = "\n\n".join(f"Input: {x}\nOutput: {y}\nExpected: {e}"
                        for x, y, e in failures)
    return f"""A language model was given this prompt:
"{prompt}"

It produced these incorrect outputs:

{shown}

List the weaknesses of the prompt that could explain these errors.
Then write an improved prompt that fixes them."""
```

## Related notes

- [[ml/nlp/decoding-strategies|Beam Search, Length Normalization, and Language Model Decoding]]
- [[ml/nlp/reading/information-retrieval|Indexing and Information Retrieval]]
