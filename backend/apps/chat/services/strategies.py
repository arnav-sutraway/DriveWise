"""Per-intent prompt strategies (US 8): built-in defaults, developer edits, custom types.

The five built-in intents have defaults in code. In the Developer Portal (Prompt
Strategies) developers can edit them, add their own response types, and change the order
intents are checked in. Those are stored as PromptStrategySetting rows and
SystemConfiguration.prompt_intent_order. The chat reads them on every question, so a
saved change applies to the next message.
"""

import logging
from dataclasses import dataclass

from django.db import DatabaseError

from .intents import (DEFAULT_TRIGGER_PHRASES, EXPLANATION, FACTUAL, GENERAL, INTENT_ORDER,
                      PRACTICE, PROCEDURE)

logger = logging.getLogger(__name__)

MAX_CUSTOM_TYPES = 10
CUSTOM_WORD_LIMIT = 150  # starting word limit for a new custom type


@dataclass(frozen=True)
class PromptStrategy:
    intent: str
    label: str
    description: str
    enabled: bool
    instructions: tuple[str, ...]
    word_limit: int
    trigger_phrases: tuple[str, ...]
    is_custom: bool = False


# In INTENT_ORDER (the default check order), with the GENERAL fallback last.
DEFAULT_STRATEGIES = {
    PRACTICE: PromptStrategy(
        intent=PRACTICE, label="Practice", enabled=True, word_limit=200,
        description="Quizzes, practice scenarios, and memory aids (creative format, grounded facts).",
        instructions=(
            "The learner wants to practice. Create what they asked for (quiz questions, a short "
            "practice scenario, or a memory aid) using ONLY facts from the passages.",
            "For a quiz, write up to 3 numbered questions, each followed by a line starting "
            "\"Answer:\" with its citation.",
            "The format can be creative, but every fact must come from the passages.",
        ),
        trigger_phrases=DEFAULT_TRIGGER_PHRASES[PRACTICE],
    ),
    PROCEDURE: PromptStrategy(
        intent=PROCEDURE, label="Step-by-step", enabled=True, word_limit=180,
        description="How to perform a maneuver, step by step.",
        instructions=(
            "The learner wants to know how to do something. Answer with numbered steps, one per line "
            "(1., 2., 3.), one action per step, in the order the passages describe them.",
            "Cite each step. Put any safety warning on its own line after the steps.",
        ),
        trigger_phrases=DEFAULT_TRIGGER_PHRASES[PROCEDURE],
    ),
    EXPLANATION: PromptStrategy(
        intent=EXPLANATION, label="Explanation", enabled=True, word_limit=170,
        description="Why a rule exists, what happens if, or how two things differ.",
        instructions=(
            "The learner wants to understand why. State the rule, then explain the reason or "
            "safety purpose behind it, as the passages describe it.",
            "If they are comparing two things, explain how they differ.",
            "Use one or two short paragraphs.",
        ),
        trigger_phrases=DEFAULT_TRIGGER_PHRASES[EXPLANATION],
    ),
    FACTUAL: PromptStrategy(
        intent=FACTUAL, label="Quick fact", enabled=True, word_limit=60,
        description="A specific rule, number, or yes/no answer.",
        instructions=(
            "The learner wants a specific fact. Start with the direct answer: the rule, number, or yes/no.",
            "Answer in 1 to 3 sentences. Quote numbers exactly as the passage gives them.",
        ),
        trigger_phrases=DEFAULT_TRIGGER_PHRASES[FACTUAL],
    ),
    # The original all-purpose prompt: no extra instructions or phrases, always on.
    GENERAL: PromptStrategy(
        intent=GENERAL, label="General", enabled=True, word_limit=150, instructions=(),
        description="Fallback for questions that match no other response type. Always on.",
        trigger_phrases=(),
    ),
}


def strategy_from_setting(setting) -> PromptStrategy:
    """Turn a saved PromptStrategySetting row (one instruction/phrase per line) into a strategy."""
    if setting.is_custom:
        label, description = setting.label, setting.description
    else:  # built-in types keep their fixed name and description
        default = DEFAULT_STRATEGIES[setting.intent]
        label, description = default.label, default.description
    general = setting.intent == GENERAL
    return PromptStrategy(
        intent=setting.intent,
        label=label,
        description=description,
        enabled=True if general else setting.enabled,
        instructions=_lines(setting.instructions),
        word_limit=setting.word_limit,
        trigger_phrases=() if general else _lines(setting.trigger_phrases),
        is_custom=setting.is_custom,
    )


def check_order(saved_order, custom_intents) -> list[str]:
    """The order non-general intents are checked in.

    The saved order first, minus intents that no longer exist. Custom types not in it
    (e.g. just created) go first, newest first, so a new type takes effect right away;
    built-in intents not in it go last in their default order.
    """
    known = set(INTENT_ORDER) | set(custom_intents)
    order = list(dict.fromkeys(intent for intent in saved_order if intent in known))
    new_custom = [intent for intent in reversed(custom_intents) if intent not in order]
    missing_builtin = [intent for intent in INTENT_ORDER if intent not in order]
    return [*new_custom, *order, *missing_builtin]


def load_strategies() -> dict[str, PromptStrategy]:
    """Every strategy (built-in and custom) in check order, GENERAL last.

    Falls back to the built-in defaults if the settings can't be read.
    """
    try:
        from apps.knowledge.models import PromptStrategySetting, SystemConfiguration

        settings_rows = list(PromptStrategySetting.objects.order_by("id"))
        config = SystemConfiguration.objects.first()
    except DatabaseError:
        # Keep answering with the defaults rather than failing the learner's question.
        logger.warning("Prompt strategies could not be read; using defaults.")
        return dict(DEFAULT_STRATEGIES)

    strategies = dict(DEFAULT_STRATEGIES)
    custom_intents = []
    for row in settings_rows:
        if row.is_custom and row.intent not in DEFAULT_STRATEGIES:
            custom_intents.append(row.intent)
        elif row.is_custom or row.intent not in DEFAULT_STRATEGIES:
            continue  # ignore inconsistent rows rather than failing
        strategies[row.intent] = strategy_from_setting(row)
    saved_order = config.prompt_intent_order if config else []
    order = check_order(saved_order if isinstance(saved_order, list) else [], custom_intents)
    return {intent: strategies[intent] for intent in (*order, GENERAL)}


def active_triggers(strategies: dict[str, PromptStrategy]) -> dict[str, tuple[str, ...]]:
    """Trigger phrases of the enabled intents, in check order, for match_intent."""
    return {intent: s.trigger_phrases for intent, s in strategies.items()
            if s.enabled and intent != GENERAL}


def _lines(text: str) -> tuple[str, ...]:
    return tuple(line.strip() for line in text.splitlines() if line.strip())
