"""Unit and HTTP tests for TalentAI M5 scoring engine."""

from __future__ import annotations

import datetime as dt
import json
import threading
import urllib.request

from app import create_server
from metrics import compute_metrics, ndcg_at_k, precision_at_k, spearman_corr
from scoring import evaluate_application, strip_personal_data

FIXED_TODAY = dt.date(2026, 6, 1)


def sample_job(**overrides):
    base = {
        "title": "Full-Stack Developer React Node.js",
        "description": "Build web applications with React, Node.js, PostgreSQL and Docker.",
        "preselect_threshold": 70,
        "borderline_threshold": 50,
        "min_years": 2,
        "experience_eliminatory": False,
        "education_level": "Master",
        "education_fields": ["Computer Science", "Software Engineering"],
        "education_eliminatory": False,
        "requirements": [
            {"name": "React", "type": "REQUIRED", "min_level": "INTERMEDIATE", "weight": 2, "is_eliminatory": False},
            {"name": "Node.js", "type": "REQUIRED", "min_level": "INTERMEDIATE", "weight": 2, "is_eliminatory": False},
            {"name": "PostgreSQL", "type": "PREFERRED", "min_level": "BEGINNER", "weight": 1, "is_eliminatory": False},
        ],
    }
    base.update(overrides)
    return base


def sample_candidate(**overrides):
    base = {
        "name": "Amina Ben Ali",
        "age": 27,
        "gender": "Female",
        "photo": "https://example.com/amina.jpg",
        "nationality": "Tunisian",
        "address": "12 Avenue Habib Bourguiba, Tunis",
        "headline": "Full-Stack Developer React & Node.js",
        "bio": "Experienced engineer building scalable React, Node.js and PostgreSQL web apps with Docker.",
        "skills": [
            {"name": "React", "level": "ADVANCED"},
            {"name": "Node.js", "level": "EXPERT"},
            {"name": "PostgreSQL", "level": "INTERMEDIATE"},
        ],
        "experience": [
            {
                "position": "Full-Stack Developer",
                "company": "Acme",
                "startDate": "2023-01-01",
                "endDate": "2026-01-01",
                "isCurrent": False,
                "description": "Developed React and Node.js services backed by PostgreSQL and Docker.",
            }
        ],
        "education": [
            {
                "degree": "Master in Computer Science",
                "institution": "INSAT",
                "field": "Computer Science",
                "startDate": "2020-09-01",
                "endDate": "2022-06-30",
            }
        ],
    }
    base.update(overrides)
    return base


def test_strong_candidate_preselected():
    res = evaluate_application(sample_candidate(), sample_job(), today=FIXED_TODAY)
    assert res["skills_score"] == 100.0
    assert res["experience_score"] == 100.0
    assert res["education_score"] == 100.0
    assert res["semantic_score"] > 40.0
    assert res["compatibility_score"] >= 70.0
    assert res["decision"] == "PRESELECTED"
    assert res["eliminatory_alert"] is False
    assert "Overall score:" in res["explanation"]


def test_weights_formula_exact():
    res = evaluate_application(sample_candidate(), sample_job(), today=FIXED_TODAY)
    expected = round(
        0.40 * res["skills_score"]
        + 0.25 * res["experience_score"]
        + 0.15 * res["education_score"]
        + 0.20 * res["semantic_score"],
        2,
    )
    assert res["compatibility_score"] == expected


def test_personal_data_never_affects_score():
    c1 = sample_candidate(
        name="Youssef Trabelsi",
        age=22,
        gender="Male",
        photo="photo_a.png",
        nationality="French",
        address="1 Rue de Paris",
    )
    c2 = sample_candidate(
        name="Salma Gharbi",
        age=54,
        gender="Female",
        photo="photo_b.png",
        nationality="Moroccan",
        address="99 Boulevard Hassan II",
    )
    job = sample_job()
    r1 = evaluate_application(c1, job, today=FIXED_TODAY)
    r2 = evaluate_application(c2, job, today=FIXED_TODAY)
    assert r1["compatibility_score"] == r2["compatibility_score"]
    assert r1["skills_score"] == r2["skills_score"]
    assert r1["experience_score"] == r2["experience_score"]
    assert r1["education_score"] == r2["education_score"]
    assert r1["semantic_score"] == r2["semantic_score"]
    cleaned = strip_personal_data(c1)
    for forbidden in ("name", "age", "gender", "photo", "nationality", "address"):
        assert forbidden not in cleaned


def test_eliminatory_skill_forces_human_review():
    job = sample_job(
        requirements=[
            {"name": "React", "type": "REQUIRED", "weight": 1, "is_eliminatory": False},
            {"name": "Kubernetes", "type": "REQUIRED", "weight": 1, "is_eliminatory": True},
        ]
    )
    res = evaluate_application(sample_candidate(), job, today=FIXED_TODAY)
    assert res["eliminatory_alert"] is True
    assert res["decision"] == "BORDERLINE"
    assert any("Kubernetes" in m["label"] for m in res["missed_eliminatory"])


def test_eliminatory_experience_and_education():
    job = sample_job(min_years=5, experience_eliminatory=True, education_level="PhD", education_eliminatory=True)
    res = evaluate_application(sample_candidate(), job, today=FIXED_TODAY)
    assert res["eliminatory_alert"] is True
    assert res["decision"] == "BORDERLINE"
    criteria = {m["criterion"] for m in res["missed_eliminatory"]}
    assert "EXPERIENCE" in criteria
    assert "EDUCATION" in criteria


def test_unset_criteria_default_to_100():
    job = sample_job(min_years=None, education_level=None, education_fields=[], requirements=[])
    cand = sample_candidate(skills=[], experience=[], education=[])
    res = evaluate_application(cand, job, today=FIXED_TODAY)
    assert res["skills_score"] == 100.0
    assert res["experience_score"] == 100.0
    assert res["education_score"] == 100.0
    assert "no minimum required" in res["explanation"].lower()


def test_custom_thresholds_respected():
    cand = sample_candidate(
        skills=[{"name": "React", "level": "ADVANCED"}],
        experience=[],
        education=[],
        bio="Some unrelated marketing text.",
    )
    job_strict = sample_job(preselect_threshold=90, borderline_threshold=80)
    r_strict = evaluate_application(cand, job_strict, today=FIXED_TODAY)
    assert r_strict["decision"] == "REJECTED"

    job_lenient = sample_job(preselect_threshold=10, borderline_threshold=5)
    r_lenient = evaluate_application(cand, job_lenient, today=FIXED_TODAY)
    assert r_lenient["decision"] == "PRESELECTED"


def test_overlapping_experience_not_double_counted():
    cand = sample_candidate(
        experience=[
            {"position": "Dev A", "company": "A", "startDate": "2022-01-01", "endDate": "2024-01-01", "isCurrent": False},
            {"position": "Dev B", "company": "B", "startDate": "2023-01-01", "endDate": "2024-01-01", "isCurrent": False},
        ]
    )
    res = evaluate_application(cand, sample_job(min_years=2), today=FIXED_TODAY)
    assert 1.9 <= res["breakdown"]["candidate_experience_years"] <= 2.1


def test_weak_candidate_rejected():
    cand = sample_candidate(
        headline="Pastry Chef",
        bio="Baking croissants and managing kitchen inventory.",
        skills=["Baking", "Menu Design"],
        experience=[{"position": "Chef", "company": "Bakery", "startDate": "2025-09-01", "endDate": "2026-01-01", "isCurrent": False}],
        education=[{"degree": "High School Diploma", "institution": "Lycee"}],
    )
    res = evaluate_application(cand, sample_job(), today=FIXED_TODAY)
    assert res["compatibility_score"] < 50.0
    assert res["decision"] == "REJECTED"


def test_ranking_metrics():
    perfect = [
        {"id": 1, "system_score": 90, "human_relevance": 3},
        {"id": 2, "system_score": 70, "human_relevance": 2},
        {"id": 3, "system_score": 40, "human_relevance": 0},
    ]
    m = compute_metrics(perfect, k=2, threshold=2)
    assert m["ndcg_at_k"] == 1.0
    assert m["precision_at_k"] == 1.0
    assert m["mrr"] == 1.0
    assert m["spearman"] == 1.0
    assert ndcg_at_k([0, 0, 1], 1) == 0.0
    assert precision_at_k([1, 0, 1, 0], 2) == 0.5
    assert spearman_corr([1, 2, 3], [3, 2, 1]) == -1.0


def test_http_endpoints():
    server = create_server("127.0.0.1", 0)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/health") as r:
            health = json.loads(r.read().decode("utf-8"))
            assert r.status == 200 and health["status"] == "ok"

        data = json.dumps({"candidate": sample_candidate(), "job": sample_job()}).encode("utf-8")
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/score",
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req) as r:
            scored = json.loads(r.read().decode("utf-8"))
            assert r.status == 200
            assert scored["decision"] == "PRESELECTED"
    finally:
        server.shutdown()
        server.server_close()
