"""The RAG pipeline: question -> retrieve -> prompt -> generate -> validate."""

from dataclasses import dataclass, field

from django.conf import settings

from apps.knowledge.services.embedding_generation import get_embedder
from apps.knowledge.services.sources import describe_sources
from apps.knowledge.services.vector_retrieval import DatabaseVectorRetriever
from apps.monitoring.metrics import time_stage

from .inference import get_llm
from .intents import GENERAL, classify_question
from .prompts import build_prompt
from .response_validation import CitationValidator
from .strategies import active_triggers, load_strategies

NO_ANSWER_MESSAGE = (
    "I couldn't find that in the driver's manuals. I only answer from the official "
    "manuals in my sources, so I won't guess. Try asking about a traffic law, road sign, "
    "or driving situation."
)


@dataclass
class ChatResult:
    answer: str
    grounded: bool
    # The passages the answer cites: [{"number", "title", "page", "url", "official_url"}].
    sources: list[dict] = field(default_factory=list)
    retrieved_chunks: list = field(default_factory=list)
    # The response type that chose the prompt (see intents.py), and its display name.
    intent: str = GENERAL
    intent_label: str = "General"


def answer_question(question: str, embedder=None, llm=None, retriever=None) -> ChatResult:
    """Answer a learner question using only passages retrieved from the knowledge base."""
    # Read on every question so Developer Portal edits apply to the next message.
    strategies = load_strategies()
    intent = classify_question(question, active_triggers(strategies))
    style = {"intent": intent, "intent_label": strategies[intent].label}
    try:
        from apps.knowledge.models import SystemConfiguration
        runtime = SystemConfiguration.objects.first()
        if runtime is not None:
            top_k = runtime.top_k
            min_score = runtime.similarity_threshold
        else:
            top_k = settings.RAG_TOP_K
            min_score = settings.RAG_MIN_SCORE
    except Exception:
        top_k = settings.RAG_TOP_K
        min_score = settings.RAG_MIN_SCORE
    with time_stage("embedding"):
        embedder = embedder or get_embedder()
        query_embedding = embedder.embed_query(question)
    with time_stage("retrieval"):
        retriever = retriever or DatabaseVectorRetriever()
        retrieved = retriever.search(query_embedding,
                                     top_k=top_k, min_score=min_score)
    if not retrieved:
        return ChatResult(NO_ANSWER_MESSAGE, grounded=False, **style)

    system_prompt, user_prompt = build_prompt(question, retrieved, intent, strategies)
    with time_stage("generation"):
        raw_answer = (llm or get_llm()).generate(system_prompt, user_prompt)

    validation = CitationValidator().validate(raw_answer, len(retrieved))
    if not validation.grounded:
        return ChatResult(NO_ANSWER_MESSAGE, grounded=False, retrieved_chunks=retrieved,
                          **style)
    return ChatResult(validation.answer, grounded=True,
                      sources=describe_sources(retrieved, validation.cited),
                      retrieved_chunks=retrieved, **style)
