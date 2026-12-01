"""Classify a learner question by intent so the prompt can be chosen at runtime (US 8).

Classification uses trigger phrases, which developers can edit in the Developer Portal
(Prompt Strategies). It needs no extra model call (no added latency or API quota), and
the same question always gets the same intent, which keeps it predictable and testable.
"""

import re
from functools import lru_cache

FACTUAL = "factual"          # a specific rule, number, or yes/no answer
EXPLANATION = "explanation"  # the reasoning behind a rule, or a comparison
PROCEDURE = "procedure"      # how to perform a maneuver, step by step
PRACTICE = "practice"        # quizzes, scenarios, and memory aids (creative)
GENERAL = "general"          # anything else: the original all-purpose prompt

INTENTS = (FACTUAL, EXPLANATION, PROCEDURE, PRACTICE, GENERAL)

# Intents are checked in this order and the first matching phrase wins. More specific
# intents come first, so "Quiz me on how to merge" is practice and "Explain how to
# merge" is a procedure. GENERAL is the fallback and has no phrases.
INTENT_ORDER = (PRACTICE, PROCEDURE, EXPLANATION, FACTUAL)

# Matched as whole words, ignoring case; "*" stands for any words in between.
# Listed in INTENT_ORDER, which is the order match_intent checks them in.
DEFAULT_TRIGGER_PHRASES = {
    PRACTICE: (
        "quiz", "test me", "flashcard", "flashcards", "flash cards", "mnemonic",
        "practice question", "practice questions", "practice test", "practice quiz",
        "practice scenario", "give me a scenario", "sample question", "sample questions",
        "help me remember", "help me memorize", "help me study", "role play", "pretend",
    ),
    PROCEDURE: (
        "how do i", "how do you", "how should i", "how can i", "how would i", "how to",
        "steps", "step by step", "step-by-step", "walk me through",
        "what is the process", "what's the process", "what is the procedure",
        "proper way to", "right way to", "correct way to",
    ),
    EXPLANATION: (
        "why", "explain", "describe", "tell me about", "tell me more",
        "what happens if", "what happens when", "difference between", "compare",
        "vs", "versus", "what does * mean", "what do * mean",
        "what is the reason", "what's the reason", "what is the point", "purpose of",
    ),
    FACTUAL: (
        "how many", "how much", "how far", "how long", "how fast", "how close",
        "how soon", "how old", "how often", "speed limit", "what is the fine",
        "penalty", "minimum", "maximum", "is it legal", "is it illegal", "is it allowed",
        "is it ok", "is it okay", "is it required", "can i", "may i", "must i",
        "should i", "am i allowed", "am i required", "do i need to", "do i have to",
        "who goes", "who has", "who must", "who should", "who yields",
        "when do i", "when should i", "when must i", "when can i",
        "what color", "what shape", "which",
    ),
}


@lru_cache(maxsize=1024)
def phrase_pattern(phrase: str) -> re.Pattern | None:
    """Compile a trigger phrase: whole words, any spacing, case-insensitive, "*" = any words.

    Returns None for phrases with no letters or digits (e.g. "*"), which would match
    every question.
    """
    if not re.search(r"\w", phrase):
        return None
    parts = [r"\s+".join(map(re.escape, part.split())) for part in phrase.split("*")]
    body = r"\b.+?\b".join(part for part in parts if part)
    return re.compile(rf"(?<!\w){body}(?!\w)", re.IGNORECASE)


def match_intent(question: str, triggers: dict | None = None) -> tuple[str, str | None]:
    """Return (intent, matched phrase). Falls back to (GENERAL, None).

    `triggers` maps each enabled intent (built-in or custom) to its phrases, in the order
    they are checked; the default phrases and INTENT_ORDER when None.
    """
    triggers = DEFAULT_TRIGGER_PHRASES if triggers is None else triggers
    text = " ".join(question.split())
    for intent, phrases in triggers.items():
        for phrase in phrases:
            pattern = phrase_pattern(phrase)
            if pattern is not None and pattern.search(text):
                return intent, phrase
    return GENERAL, None


def classify_question(question: str, triggers: dict | None = None) -> str:
    """Return the intent for a learner question; GENERAL when no phrase matches."""
    return match_intent(question, triggers)[0]
