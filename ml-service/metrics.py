"""
TalentAI M5 — Ranking quality metrics (US-1014, Python stdlib only).
Evaluates system ranking against a hand-ranked relevance list.
"""

from __future__ import annotations

import math
from typing import Dict, List


def ndcg_at_k(relevances: List[float], k: int) -> float:
    if k <= 0 or not relevances:
        return 0.0
    top = relevances[:k]
    dcg = sum((2.0 ** r - 1.0) / math.log2(idx + 2) for idx, r in enumerate(top))
    ideal = sorted(relevances, reverse=True)[:k]
    idcg = sum((2.0 ** r - 1.0) / math.log2(idx + 2) for idx, r in enumerate(ideal))
    return round(dcg / idcg, 4) if idcg > 0 else 0.0


def precision_at_k(relevances: List[float], k: int, threshold: float = 1.0) -> float:
    if k <= 0 or not relevances:
        return 0.0
    top = relevances[:k]
    hits = sum(1 for r in top if r >= threshold)
    return round(hits / min(k, len(top)), 4)


def mrr(relevances: List[float], threshold: float = 1.0) -> float:
    for idx, r in enumerate(relevances, start=1):
        if r >= threshold:
            return round(1.0 / idx, 4)
    return 0.0


def _ranks(values: List[float]) -> List[float]:
    indexed = sorted(enumerate(values), key=lambda x: x[1], reverse=True)
    ranks = [0.0] * len(values)
    i = 0
    while i < len(indexed):
        j = i
        while j + 1 < len(indexed) and indexed[j + 1][1] == indexed[i][1]:
            j += 1
        avg_rank = (i + j) / 2.0 + 1.0
        for t in range(i, j + 1):
            ranks[indexed[t][0]] = avg_rank
        i = j + 1
    return ranks


def spearman_corr(predicted: List[float], expected: List[float]) -> float:
    n = len(predicted)
    if n < 2 or len(expected) != n:
        return 0.0
    rp = _ranks(predicted)
    re_ = _ranks(expected)
    mean_p = sum(rp) / n
    mean_e = sum(re_) / n
    num = sum((a - mean_p) * (b - mean_e) for a, b in zip(rp, re_))
    den_p = math.sqrt(sum((a - mean_p) ** 2 for a in rp))
    den_e = math.sqrt(sum((b - mean_e) ** 2 for b in re_))
    if den_p == 0.0 or den_e == 0.0:
        return 0.0
    return round(num / (den_p * den_e), 4)


def compute_metrics(items: List[Dict], k: int = 5, threshold: float = 1.0) -> Dict:
    """
    items: list of {"id": ..., "system_score": float, "human_relevance": float}
    """
    if not items:
        return {"count": 0, "k": k, "ndcg_at_k": 0.0, "precision_at_k": 0.0, "mrr": 0.0, "spearman": 0.0}

    ordered = sorted(items, key=lambda x: float(x.get("system_score", 0.0)), reverse=True)
    relevances = [float(x.get("human_relevance", 0.0)) for x in ordered]
    pred_scores = [float(x.get("system_score", 0.0)) for x in items]
    exp_scores = [float(x.get("human_relevance", 0.0)) for x in items]

    return {
        "count": len(items),
        "k": k,
        "ndcg_at_k": ndcg_at_k(relevances, k),
        "precision_at_k": precision_at_k(relevances, k, threshold=threshold),
        "mrr": mrr(relevances, threshold=threshold),
        "spearman": spearman_corr(pred_scores, exp_scores),
    }
