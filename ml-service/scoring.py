"""
TalentAI M5 — Bias-free candidate/job scoring engine (Python stdlib only).

Weights:
  - Skills:          40%
  - Experience:      25%
  - Education:       15%
  - Text similarity: 20%

Personal data (name, age, gender, photo, nationality, address, contact info,
and social URLs) is explicitly stripped before any computation.
"""

from __future__ import annotations

import datetime as _dt
import math
import re
import unicodedata
from collections import Counter
from typing import Any, Dict, Iterable, List, Optional, Tuple

WEIGHTS = {
    "skills": 0.40,
    "experience": 0.25,
    "education": 0.15,
    "semantic": 0.20,
}

# Fields strictly excluded from scoring (US-1011)
PERSONAL_FIELDS = {
    "name",
    "full_name",
    "fullname",
    "first_name",
    "firstname",
    "last_name",
    "lastname",
    "age",
    "birth_date",
    "birthdate",
    "date_of_birth",
    "dob",
    "gender",
    "sex",
    "photo",
    "avatar",
    "picture",
    "image",
    "nationality",
    "citizenship",
    "address",
    "street",
    "postal_code",
    "zip",
    "city",
    "country",
    "location",
    "phone",
    "mobile",
    "telephone",
    "email",
    "mail",
    "linkedin",
    "github",
    "portfolio",
    "website",
    "marital_status",
    "religion",
    "disability",
    "ethnicity",
}

LEVEL_RANK = {
    "beginner": 1,
    "debutant": 1,
    "junior": 1,
    "basic": 1,
    "intermediate": 2,
    "intermediaire": 2,
    "confirmed": 2,
    "confirme": 2,
    "advanced": 3,
    "avance": 3,
    "senior": 3,
    "proficient": 3,
    "expert": 4,
    "lead": 4,
    "master": 4,
}

EDUCATION_RANK = {
    "none": 0,
    "high_school": 1,
    "bac": 1,
    "baccalaureat": 1,
    "baccalaureate": 1,
    "lycee": 1,
    "associate": 2,
    "bts": 2,
    "dut": 2,
    "deug": 2,
    "diploma": 2,
    "bac+2": 2,
    "bachelor": 3,
    "licence": 3,
    "license": 3,
    "bsc": 3,
    "ba": 3,
    "bac+3": 3,
    "master": 4,
    "msc": 4,
    "ma": 4,
    "mba": 4,
    "engineering": 4,
    "engineer": 4,
    "ingenieur": 4,
    "bac+5": 4,
    "phd": 5,
    "doctor": 5,
    "doctorate": 5,
    "doctorat": 5,
    "bac+8": 5,
}

# Bilingual English + French stop words for shared-words similarity
STOP_WORDS = {
    "a", "an", "the", "and", "or", "of", "to", "in", "for", "on", "with", "at",
    "by", "from", "as", "is", "are", "was", "were", "be", "been", "being",
    "have", "has", "had", "do", "does", "did", "will", "would", "should",
    "could", "can", "may", "might", "this", "that", "these", "those", "it",
    "its", "we", "our", "you", "your", "they", "their", "them", "he", "she",
    "his", "her", "who", "what", "when", "where", "which", "while", "also",
    "not", "no", "but", "if", "then", "than", "more", "most", "very", "such",
    "into", "over", "under", "about", "after", "before", "between", "through",
    "all", "any", "each", "other", "new", "work", "working", "experience",
    "using", "used", "use", "role", "team", "join", "looking", "seeking",
    "strong", "good", "well", "etc",
    "le", "la", "les", "un", "une", "des", "du", "de", "d", "l", "et", "ou",
    "en", "pour", "par", "sur", "sous", "dans", "avec", "sans", "chez", "vers",
    "est", "sont", "etre", "avoir", "a", "au", "aux", "ce", "cet", "cette",
    "ces", "qui", "que", "quoi", "dont", "ne", "pas", "plus", "moins", "tres",
    "nous", "vous", "ils", "elles", "son", "sa", "ses", "leur", "leurs",
    "mais", "donc", "car", "ni", "si", "comme", "tout", "tous", "toute",
    "toutes", "autre", "autres", "meme", "aussi", "ainsi", "entre", "apres",
    "avant", "pendant", "notre", "nos", "votre", "vos", "poste", "offre",
    "profil", "recherche", "recherchons", "equipe", "mission", "missions",
}


def strip_accents(text: str) -> str:
    if not text:
        return ""
    decomposed = unicodedata.normalize("NFD", str(text))
    return "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", strip_accents(text).lower()).strip()


def normalize_skill(name: str) -> str:
    cleaned = normalize_text(name)
    cleaned = cleaned.replace("node js", "nodejs").replace("node.js", "nodejs")
    cleaned = cleaned.replace("react js", "react").replace("react.js", "react")
    cleaned = cleaned.replace("vue js", "vue").replace("vue.js", "vue")
    cleaned = cleaned.replace("express js", "express").replace("express.js", "express")
    cleaned = cleaned.replace("postgres", "postgresql")
    if cleaned.startswith("postgresqlql"):
        cleaned = "postgresql"
    return cleaned


def strip_personal_data(candidate: Dict[str, Any]) -> Dict[str, Any]:
    """Return a clean copy of candidate dict with all personal fields removed."""
    cleaned: Dict[str, Any] = {}
    for key, value in (candidate or {}).items():
        lk = key.lower()
        if lk in PERSONAL_FIELDS:
            continue
        if isinstance(value, list):
            new_list = []
            for item in value:
                if isinstance(item, dict):
                    # Preserve skill "name" inside the skills array (it is a technology, not a person's name)
                    allowed_override = {"name"} if lk == "skills" else set()
                    new_list.append(
                        {
                            ik: iv
                            for ik, iv in item.items()
                            if ik.lower() not in PERSONAL_FIELDS or ik.lower() in allowed_override
                        }
                    )
                else:
                    new_list.append(item)
            cleaned[key] = new_list
        elif isinstance(value, dict):
            cleaned[key] = {
                ik: iv for ik, iv in value.items() if ik.lower() not in PERSONAL_FIELDS
            }
        else:
            cleaned[key] = value
    return cleaned


def parse_level_rank(level: Optional[str]) -> Optional[int]:
    if not level:
        return None
    norm = normalize_text(level)
    if norm in LEVEL_RANK:
        return LEVEL_RANK[norm]
    for token, rank in LEVEL_RANK.items():
        if token in norm:
            return rank
    return None


def parse_education_rank(value: Optional[str]) -> int:
    if not value:
        return 0
    norm = normalize_text(value)
    # Check exact key first
    if norm in EDUCATION_RANK:
        return EDUCATION_RANK[norm]
    # Check longest keyword matches first (so bac+5 beats bac, master beats ma)
    matches = [
        (len(k), r)
        for k, r in EDUCATION_RANK.items()
        if re.search(rf"(?<![a-z0-9]){re.escape(k)}(?![a-z0-9])", norm)
    ]
    if matches:
        return max(matches, key=lambda x: x[1])[1]
    return 0


def parse_date(value: Any) -> Optional[_dt.date]:
    if not value:
        return None
    if isinstance(value, _dt.date):
        return value
    s = str(value).strip()[:10]
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", s)
    if m:
        try:
            return _dt.date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        except ValueError:
            return None
    m = re.match(r"^(\d{4})-(\d{2})$", s)
    if m:
        try:
            return _dt.date(int(m.group(1)), int(m.group(2)), 1)
        except ValueError:
            return None
    m = re.match(r"^(\d{4})$", s)
    if m:
        return _dt.date(int(m.group(1)), 1, 1)
    return None


def compute_experience_years(
    experiences: Iterable[Dict[str, Any]],
    fallback_total_years: Optional[float] = None,
    today: Optional[_dt.date] = None,
) -> float:
    ref_today = today or _dt.date.today()
    intervals: List[Tuple[_dt.date, _dt.date]] = []

    for exp in experiences or []:
        if not isinstance(exp, dict):
            continue
        start = parse_date(exp.get("startDate") or exp.get("start_date"))
        if not start:
            continue
        is_current = bool(exp.get("isCurrent") or exp.get("is_current"))
        end = ref_today if is_current else parse_date(exp.get("endDate") or exp.get("end_date"))
        if not end:
            end = ref_today
        if end < start:
            continue
        intervals.append((start, end))

    if not intervals:
        if fallback_total_years is not None:
            try:
                return round(max(0.0, float(fallback_total_years)), 2)
            except (TypeError, ValueError):
                return 0.0
        return 0.0

    # Merge overlapping intervals so concurrent jobs are not double-counted
    intervals.sort(key=lambda pair: pair[0])
    merged: List[Tuple[_dt.date, _dt.date]] = [intervals[0]]
    for start, end in intervals[1:]:
        prev_start, prev_end = merged[-1]
        if start <= prev_end:
            merged[-1] = (prev_start, max(prev_end, end))
        else:
            merged.append((start, end))

    total_days = sum((end - start).days for start, end in merged)
    return round(max(0.0, total_days / 365.25), 2)


def tokenize(text: str) -> List[str]:
    if not text:
        return []
    cleaned = strip_accents(text).lower()
    # Keep tech tokens like c#, c++, node.js, .net, ci/cd
    tokens = re.findall(r"[a-z0-9]+(?:[+#./-][a-z0-9]+)*", cleaned)
    result = []
    for tok in tokens:
        t = tok.strip(".-/")
        if len(t) < 2 and t not in {"c", "r"}:
            continue
        if t in STOP_WORDS:
            continue
        result.append(t)
    return result


def cosine_similarity(tokens_a: List[str], tokens_b: List[str]) -> float:
    if not tokens_a or not tokens_b:
        return 0.0
    ca = Counter(tokens_a)
    cb = Counter(tokens_b)
    common = set(ca.keys()) & set(cb.keys())
    if not common:
        return 0.0
    dot = sum(ca[t] * cb[t] for t in common)
    mag_a = math.sqrt(sum(v * v for v in ca.values()))
    mag_b = math.sqrt(sum(v * v for v in cb.values()))
    if mag_a == 0.0 or mag_b == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (mag_a * mag_b)))


def _scrub_tokens(text: str, forbidden_values: Iterable[str]) -> str:
    """Remove literal occurrences of excluded personal data strings from free text."""
    result = text or ""
    for val in forbidden_values:
        if not val:
            continue
        s = str(val).strip()
        if len(s) >= 2:
            result = re.sub(re.escape(s), " ", result, flags=re.IGNORECASE)
    return result


def _collect_forbidden_values(raw_candidate: Dict[str, Any]) -> List[str]:
    vals: List[str] = []
    for k, v in (raw_candidate or {}).items():
        if k.lower() in PERSONAL_FIELDS and isinstance(v, (str, int, float)):
            s = str(v).strip()
            if s:
                vals.append(s)
                # Also strip individual name parts (len >= 3) so a candidate's name
                # inside bio/text never perturbs similarity score
                if k.lower() in {"name", "full_name", "fullname"}:
                    for part in s.split():
                        if len(part) >= 3:
                            vals.append(part)
    return vals


def score_skills(
    candidate: Dict[str, Any], requirements: List[Dict[str, Any]]
) -> Tuple[float, List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]], str]:
    if not requirements:
        return 100.0, [], [], [], "No skill requirements specified for this job (defaulted to 100%)."

    # Build normalized candidate skill map -> highest known level rank
    cand_map: Dict[str, Dict[str, Any]] = {}
    for raw in candidate.get("skills") or []:
        if isinstance(raw, str):
            name = raw.strip()
            level = None
            years = None
        elif isinstance(raw, dict):
            name = str(raw.get("name") or raw.get("skill_name") or "").strip()
            level = raw.get("level")
            years = raw.get("years")
        else:
            continue
        if not name:
            continue
        key = normalize_skill(name)
        rank = parse_level_rank(level)
        existing = cand_map.get(key)
        if not existing or (rank or 0) > (existing.get("rank") or 0):
            cand_map[key] = {"name": name, "level": level, "rank": rank, "years": years}

    weights_raw = []
    for req in requirements:
        w = req.get("weight")
        try:
            wv = float(w) if w is not None else 1.0
        except (TypeError, ValueError):
            wv = 1.0
        weights_raw.append(max(0.0, wv))

    use_equal = sum(weights_raw) == 0.0
    total_weight = 0.0
    earned_weight = 0.0
    matched: List[Dict[str, Any]] = []
    missing: List[Dict[str, Any]] = []
    missed_eliminatory: List[Dict[str, Any]] = []

    for req, raw_w in zip(requirements, weights_raw):
        req_name = str(req.get("name") or req.get("skill_name") or "").strip()
        if not req_name:
            continue
        req_key = normalize_skill(req_name)
        req_type = str(req.get("type") or "REQUIRED").upper()
        min_level = req.get("min_level") or req.get("minLevel")
        min_rank = parse_level_rank(min_level)
        is_elim = bool(req.get("is_eliminatory") or req.get("isEliminatory"))
        w = 1.0 if use_equal else raw_w
        total_weight += w

        cand_entry = cand_map.get(req_key)
        # Fallback substring match for compound labels like "React 18" vs "React"
        if cand_entry is None:
            for ck, cv in cand_map.items():
                if len(req_key) >= 3 and re.search(rf"(?<![a-z0-9]){re.escape(req_key)}(?![a-z0-9])", ck):
                    cand_entry = cv
                    break

        if cand_entry is not None:
            cand_rank = cand_entry.get("rank")
            if min_rank is not None and cand_rank is not None and cand_rank < min_rank:
                credit = max(0.25, cand_rank / min_rank)
                item = {
                    "name": req_name,
                    "type": req_type,
                    "min_level": min_level,
                    "candidate_level": cand_entry.get("level"),
                    "weight": round(w, 2),
                    "is_eliminatory": is_elim,
                    "met": False,
                    "partial": True,
                }
                earned_weight += w * credit
                matched.append(item)
                if is_elim:
                    missed_eliminatory.append({
                        "criterion": "SKILL_LEVEL",
                        "label": f"{req_name} (required level {min_level}, found {cand_entry.get('level')})",
                    })
            else:
                earned_weight += w
                matched.append({
                    "name": req_name,
                    "type": req_type,
                    "min_level": min_level,
                    "candidate_level": cand_entry.get("level"),
                    "weight": round(w, 2),
                    "is_eliminatory": is_elim,
                    "met": True,
                    "partial": False,
                })
        else:
            missing.append({
                "name": req_name,
                "type": req_type,
                "min_level": min_level,
                "weight": round(w, 2),
                "is_eliminatory": is_elim,
            })
            if is_elim:
                missed_eliminatory.append({
                    "criterion": "SKILL",
                    "label": f"Missing eliminatory skill: {req_name}",
                })

    score = round((earned_weight / total_weight) * 100.0, 2) if total_weight > 0 else 100.0
    note = f"Matched {len(matched)}/{len(matched) + len(missing)} required/preferred skills."
    return score, matched, missing, missed_eliminatory, note


def score_experience(
    candidate: Dict[str, Any],
    job: Dict[str, Any],
    today: Optional[_dt.date] = None,
) -> Tuple[float, float, List[Dict[str, Any]], str]:
    cand_years = compute_experience_years(
        candidate.get("experience") or [],
        fallback_total_years=candidate.get("total_experience_years"),
        today=today,
    )
    min_years_raw = job.get("min_years")
    if min_years_raw is None or min_years_raw == "":
        return 100.0, cand_years, [], f"{cand_years} yr(s) experience; no minimum required for this job (defaulted to 100%)."

    try:
        min_years = float(min_years_raw)
    except (TypeError, ValueError):
        return 100.0, cand_years, [], f"{cand_years} yr(s) experience; no valid minimum required (defaulted to 100%)."

    if min_years <= 0:
        return 100.0, cand_years, [], f"{cand_years} yr(s) experience; no minimum required for this job (defaulted to 100%)."

    is_elim = bool(job.get("experience_eliminatory"))
    if cand_years >= min_years:
        return 100.0, cand_years, [], f"{cand_years} yr(s) experience meets minimum requirement ({min_years} yr(s))."

    score = round(max(0.0, min(100.0, (cand_years / min_years) * 100.0)), 2)
    missed = []
    if is_elim:
        missed.append({
            "criterion": "EXPERIENCE",
            "label": f"Experience below eliminatory minimum ({cand_years} yr(s) < {min_years} yr(s))",
        })
    return score, cand_years, missed, f"{cand_years} yr(s) experience vs {min_years} yr(s) required."


def score_education(
    candidate: Dict[str, Any], job: Dict[str, Any]
) -> Tuple[float, int, List[Dict[str, Any]], str]:
    educations = candidate.get("education") or []
    best_rank = 0
    best_label = "Not specified"
    cand_field_texts: List[str] = []

    for edu in educations:
        if not isinstance(edu, dict):
            continue
        degree = str(edu.get("degree") or "").strip()
        field = str(edu.get("field") or "").strip()
        desc = str(edu.get("description") or "").strip()
        rank = parse_education_rank(degree)
        if rank > best_rank:
            best_rank = rank
            best_label = degree or "Specified"
        cand_field_texts.extend([degree, field, desc])

    req_level_raw = job.get("education_level")
    req_fields = [normalize_text(f) for f in (job.get("education_fields") or []) if str(f).strip()]
    req_rank = parse_education_rank(req_level_raw) if req_level_raw else 0
    is_elim = bool(job.get("education_eliminatory"))

    if not req_level_raw or req_rank == 0:
        return 100.0, best_rank, [], f"Highest degree: {best_label}; no minimum education required (defaulted to 100%)."

    level_score = 100.0 if best_rank >= req_rank else round((best_rank / req_rank) * 100.0, 2)
    missed = []
    if is_elim and best_rank < req_rank:
        missed.append({
            "criterion": "EDUCATION",
            "label": f"Education below eliminatory minimum (found: {best_label}, required: {req_level_raw})",
        })

    if req_fields:
        haystack = normalize_text(" ".join(cand_field_texts))
        field_matched = any(rf in haystack for rf in req_fields)
        field_score = 100.0 if field_matched else 0.0
        final_score = round(0.70 * level_score + 0.30 * field_score, 2)
        field_note = "field matched" if field_matched else f"preferred field(s) not found ({', '.join(req_fields)})"
        return final_score, best_rank, missed, f"Degree: {best_label} vs required {req_level_raw}; {field_note}."

    return level_score, best_rank, missed, f"Degree: {best_label} vs required {req_level_raw}."


def score_semantic(
    clean_candidate: Dict[str, Any],
    job: Dict[str, Any],
    forbidden_values: Iterable[str],
) -> Tuple[float, List[str], str]:
    cand_parts: List[str] = []
    if clean_candidate.get("headline"):
        cand_parts.append(str(clean_candidate["headline"]))
    if clean_candidate.get("bio"):
        cand_parts.append(str(clean_candidate["bio"]))
    if clean_candidate.get("summary"):
        cand_parts.append(str(clean_candidate["summary"]))
    for s in clean_candidate.get("skills") or []:
        if isinstance(s, str):
            cand_parts.append(s)
        elif isinstance(s, dict):
            cand_parts.append(str(s.get("name") or s.get("skill_name") or ""))
    for exp in clean_candidate.get("experience") or []:
        if isinstance(exp, dict):
            cand_parts.append(str(exp.get("position") or ""))
            cand_parts.append(str(exp.get("description") or ""))
    for edu in clean_candidate.get("education") or []:
        if isinstance(edu, dict):
            cand_parts.append(str(edu.get("degree") or ""))
            cand_parts.append(str(edu.get("field") or ""))
            cand_parts.append(str(edu.get("description") or ""))

    job_parts: List[str] = [
        str(job.get("title") or ""),
        str(job.get("description") or ""),
    ]
    for req in job.get("requirements") or []:
        if isinstance(req, dict):
            job_parts.append(str(req.get("name") or req.get("skill_name") or ""))
    for f in job.get("education_fields") or []:
        job_parts.append(str(f))

    cand_text = _scrub_tokens(" ".join(cand_parts), forbidden_values)
    job_text = " ".join(job_parts)

    cand_tokens = tokenize(cand_text)
    job_tokens = tokenize(job_text)
    sim = cosine_similarity(cand_tokens, job_tokens)
    score = round(sim * 100.0, 2)
    shared = sorted(set(cand_tokens) & set(job_tokens))[:15]
    note = (
        f"Shared-word cosine similarity: {score}% ({len(shared)} common keyword(s))."
        if shared
        else "No overlapping keywords found between CV and offer description."
    )
    return score, shared, note


def evaluate_application(
    raw_candidate: Dict[str, Any],
    job: Dict[str, Any],
    today: Optional[_dt.date] = None,
) -> Dict[str, Any]:
    forbidden = _collect_forbidden_values(raw_candidate or {})
    clean_candidate = strip_personal_data(raw_candidate or {})

    requirements = job.get("requirements") or []
    preselect = float(job.get("preselect_threshold") if job.get("preselect_threshold") is not None else 70.0)
    borderline = float(job.get("borderline_threshold") if job.get("borderline_threshold") is not None else 50.0)

    skills_score, matched, missing, missed_skills_elim, skills_note = score_skills(clean_candidate, requirements)
    exp_score, cand_years, missed_exp_elim, exp_note = score_experience(clean_candidate, job, today=today)
    edu_score, best_edu_rank, missed_edu_elim, edu_note = score_education(clean_candidate, job)
    sem_score, shared_terms, sem_note = score_semantic(clean_candidate, job, forbidden)

    total = (
        WEIGHTS["skills"] * skills_score
        + WEIGHTS["experience"] * exp_score
        + WEIGHTS["education"] * edu_score
        + WEIGHTS["semantic"] * sem_score
    )
    compatibility_score = round(max(0.0, min(100.0, total)), 2)

    missed_eliminatory = missed_skills_elim + missed_exp_elim + missed_edu_elim
    eliminatory_alert = len(missed_eliminatory) > 0

    if eliminatory_alert:
        decision = "BORDERLINE"
    elif compatibility_score >= preselect:
        decision = "PRESELECTED"
    elif compatibility_score >= borderline:
        decision = "BORDERLINE"
    else:
        decision = "REJECTED"

    explanation_lines = [
        f"Overall score: {compatibility_score}/100 ({decision}).",
        f"- Skills (40%): {skills_score}/100 — {skills_note}",
        f"- Experience (25%): {exp_score}/100 — {exp_note}",
        f"- Education (15%): {edu_score}/100 — {edu_note}",
        f"- Text similarity (20%): {sem_score}/100 — {sem_note}",
    ]
    if eliminatory_alert:
        reasons = "; ".join(m["label"] for m in missed_eliminatory)
        explanation_lines.append(f"⚠ Eliminatory criterion not met — sent to human review: {reasons}")
    else:
        explanation_lines.append(
            f"Thresholds applied: preselected >= {preselect}, to review {borderline}–{round(preselect - 0.01, 2)}, not retained < {borderline}."
        )
    explanation_lines.append("Fairness: personal data (name, age, gender, photo, nationality, address) excluded from scoring.")

    return {
        "compatibility_score": compatibility_score,
        "skills_score": skills_score,
        "experience_score": exp_score,
        "education_score": edu_score,
        "semantic_score": sem_score,
        "matched_skills": matched,
        "missing_skills": missing,
        "decision": decision,
        "eliminatory_alert": eliminatory_alert,
        "missed_eliminatory": missed_eliminatory,
        "explanation": "\n".join(explanation_lines),
        "breakdown": {
            "weights": WEIGHTS,
            "thresholds": {"preselect": preselect, "borderline": borderline},
            "candidate_experience_years": cand_years,
            "candidate_education_rank": best_edu_rank,
            "shared_terms": shared_terms,
            "personal_fields_excluded": sorted(PERSONAL_FIELDS),
        },
    }
