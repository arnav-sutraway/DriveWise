"""Prompt construction: tell the model to answer only from the retrieved passages.

The system prompt is assembled at runtime from shared grounding rules plus the
instructions for the question's intent (US 8), taken from the prompt strategies that
developers edit in the Developer Portal. The grounding rules are identical for every
intent and cannot be edited, so citation validation works whatever the answer style.
"""

from apps.knowledge.services.vector_retrieval import RetrievedChunk

from .intents import GENERAL
from .strategies import DEFAULT_STRATEGIES, PromptStrategy

NO_ANSWER_TOKEN = "NO_ANSWER"

ROLE = "You are Driver Ed Coach, a patient driving instructor for new and returning drivers."

# Included in every prompt, whatever the intent.
BASE_RULES = (
    "Answer ONLY with information found in the numbered manual passages provided. Never use outside knowledge.",
    "Cite every rule you state with its passage number in square brackets, e.g. [1] or [1][3].",
    f"If the passages do not contain the answer, reply with exactly {NO_ANSWER_TOKEN} and nothing else.",
    "Do not invent numbers (speeds, distances, fines). Only state numbers that appear in the passages.",
    "Use plain, friendly language a 16-year-old or someone new to US roads can follow.",
    "Write plain text only: no Markdown symbols such as **, #, or bullet asterisks.",
)


def build_system_prompt(intent: str, strategies: dict[str, PromptStrategy] | None = None) -> str:
    """Compose the system prompt for an intent; unknown intents use the general prompt.

    `strategies` are the active ones (load_strategies()); the built-in defaults when None.
    """
    strategies = strategies or DEFAULT_STRATEGIES
    strategy = strategies.get(intent) or strategies.get(GENERAL) or DEFAULT_STRATEGIES[GENERAL]
    rules = [*BASE_RULES, *strategy.instructions, f"Keep it under {strategy.word_limit} words."]
    numbered = "\n".join(f"{number}. {rule}" for number, rule in enumerate(rules, start=1))
    return f"{ROLE}\nRules:\n{numbered}"


def format_passages(retrieved: list[RetrievedChunk]) -> str:
    blocks = []
    for number, item in enumerate(retrieved, start=1):
        chunk = item.chunk
        label = chunk.document.title
        if chunk.page:
            label += f" (p. {chunk.page})"
        blocks.append(f"[{number}] {label}\n{chunk.text}")
    return "\n\n".join(blocks)


def build_prompt(question: str, retrieved: list[RetrievedChunk], intent: str = GENERAL,
                 strategies: dict[str, PromptStrategy] | None = None) -> tuple[str, str]:
    """Return (system_prompt, user_prompt) for the question, its intent, and the passages."""
    user_prompt = (
        f"Manual passages:\n\n{format_passages(retrieved)}\n\n"
        f"Learner's question: {question}"
    )
    return build_system_prompt(intent, strategies), user_prompt
