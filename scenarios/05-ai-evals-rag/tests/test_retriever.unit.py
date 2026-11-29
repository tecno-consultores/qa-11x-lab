"""Unit tests for deterministic offline RAG retriever."""

from __future__ import annotations

import pytest

from src.retriever import build_grounded_answer, retrieve_top_k


def test_retrieve_top_k_ranks_relevant_doc_first() -> None:
    results = retrieve_top_k("What port does Orders API listen on?")
    assert len(results) >= 1
    assert results[0].doc_id == "doc-orders-01"


def test_build_grounded_answer_cites_doc_id() -> None:
    answer, contexts = build_grounded_answer("What is the Rule Zero docker policy?")
    assert "[doc-docker-02]" in answer
    assert any(ctx.startswith("[doc-docker-02]") for ctx in contexts)


def test_retrieve_rejects_non_positive_top_k() -> None:
    with pytest.raises(ValueError, match="top_k"):
        retrieve_top_k("orders", top_k=0)
