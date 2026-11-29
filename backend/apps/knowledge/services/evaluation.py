"""Semantic comparison helpers for response evaluations."""

import math

from .embedding_generation import EmbeddingGenerator


def semantic_answer_similarity(
    expected_answer: str,
    actual_answer: str,
    embedder: EmbeddingGenerator,
) -> float:
    """Return cosine similarity in [0, 1], using the active RAG embedding space."""
    if not expected_answer.strip() or not actual_answer.strip():
        return 0.0

    vectors = embedder.embed_documents([expected_answer, actual_answer])
    if len(vectors) != 2 or len(vectors[0]) != len(vectors[1]) or not vectors[0]:
        raise RuntimeError("The embedding provider returned incompatible answer vectors.")

    expected_norm = math.sqrt(math.fsum(value * value for value in vectors[0]))
    actual_norm = math.sqrt(math.fsum(value * value for value in vectors[1]))
    if expected_norm == 0 or actual_norm == 0:
        return 0.0

    dot_product = math.fsum(left * right for left, right in zip(vectors[0], vectors[1]))
    similarity = dot_product / (expected_norm * actual_norm)
    if not math.isfinite(similarity):
        raise RuntimeError("The embedding provider returned a non-finite answer similarity.")
    return max(0.0, min(1.0, similarity))
