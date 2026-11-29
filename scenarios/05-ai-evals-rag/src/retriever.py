"""Deterministic offline RAG retriever with [doc_id] grounded citations."""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass

_TOKEN_RE = re.compile(r"[a-z0-9]+")


@dataclass(frozen=True)
class KnowledgeDocument:
    """Single knowledge corpus entry with a stable citation identifier."""

    doc_id: str
    title: str
    body: str


DEFAULT_CORPUS: tuple[KnowledgeDocument, ...] = (
    KnowledgeDocument(
        doc_id="doc-orders-01",
        title="Orders API Runtime Contract",
        body="Orders API listens on port 8000 under /api/v1 and requires 95% unit coverage.",
    ),
    KnowledgeDocument(
        doc_id="doc-docker-02",
        title="Rule Zero Ephemeral Docker Policy",
        body="All QA containers execute non-root with --rm --restart=no --network none and max 1 container.",
    ),
    KnowledgeDocument(
        doc_id="doc-git-03",
        title="QA-GIT-GATE-01 Local Commit Gate",
        body="Agents stop at local git commit and never invoke automatic git push.",
    ),
)


def _tokenize(text: str) -> set[str]:
    return set(_TOKEN_RE.findall(text.lower()))


def retrieve_top_k(
    query: str,
    corpus: Sequence[KnowledgeDocument] = DEFAULT_CORPUS,
    top_k: int = 2,
) -> list[KnowledgeDocument]:
    """Rank corpus documents deterministically by lexical overlap with query."""
    if top_k <= 0:
        raise ValueError("top_k must be positive")
    query_tokens = _tokenize(query)
    if not query_tokens:
        return []
    scored = [
        (len(query_tokens & _tokenize(f"{doc.title} {doc.body}")), doc.doc_id, doc)
        for doc in corpus
    ]
    matched = [item for item in scored if item[0] > 0]
    matched.sort(key=lambda item: (-item[0], item[1]))
    return [item[2] for item in matched[:top_k]]


def build_grounded_answer(
    query: str,
    corpus: Sequence[KnowledgeDocument] = DEFAULT_CORPUS,
) -> tuple[str, list[str]]:
    """Produce a grounded answer with explicit [doc_id] citations and retrieval context."""
    docs = retrieve_top_k(query, corpus=corpus, top_k=2)
    if not docs:
        return ("No grounded evidence found in corpus.", [])
    contexts = [f"[{doc.doc_id}] {doc.body}" for doc in docs]
    lead = docs[0]
    answer = f"According to [{lead.doc_id}], {lead.body}"
    return (answer, contexts)
