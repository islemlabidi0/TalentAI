"""
TalentAI M3 - Note de qualité d'un CV (score ATS sur 100).

Six critères, avec des règles fixes et sans IA : le même CV a toujours la même note.

    sections      30   compétences, expérience, études (10 points chacune)
    descriptions  20   part des expériences avec au moins 2 lignes de détail
    dates         15   part des expériences avec un début et une fin (ou « Présent »)
    skills        15   3 points par compétence distincte, maximum 5
    contact       10   email (5) et téléphone (5)
    length        10   une ou deux pages

On lit surtout le TEXTE BRUT du CV. Les données déjà extraites (parsed_data) ne
suffisent pas : une expérience sans date n'y figure pas du tout, et le CV perdrait
alors 45 points au lieu de 15.

Aucune donnée personnelle n'est renvoyée : seulement la note, les problèmes et les conseils.
Les messages affichés au candidat sont en anglais, comme le reste du site.
"""

from __future__ import annotations

import math
import re
import unicodedata
from typing import Any, Dict, List, Optional

MAX_POINTS = {
    "sections": 30,
    "descriptions": 20,
    "dates": 15,
    "skills": 15,
    "contact": 10,
    "length": 10,
}

POINTS_PER_SECTION = 10
POINTS_PER_SKILL = 3
MIN_DETAIL_LINES = 2      # lignes de détail attendues par expérience
MIN_DETAIL_WORDS = 3      # en dessous, une ligne n'apporte rien
MAX_SKILL_WORDS = 4       # au-delà, c'est une phrase et pas une compétence
MAX_PAGES = 2
WORDS_PER_PAGE = 500      # sert seulement si le nombre de pages est inconnu (Word, TXT)
MAX_CHARS = 50_000        # un CV fait environ 3 000 caractères ; on coupe les fichiers anormaux


# --------------------------------------------------------------------------
# 1. Outils sur le texte
# --------------------------------------------------------------------------
def normalize(text: str) -> str:
    """Minuscules, sans accents, espaces simples : « Études  » devient « etudes »."""
    decomposed = unicodedata.normalize("NFD", text)
    plain = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return re.sub(r"\s+", " ", plain.replace("’", "'")).strip().lower()


BULLET = re.compile(r"^\s*(?:[•▪◦‣●○■□➢➤✓✔*·\uf0b7]|[-–—](?=\s))\s*")


def is_bullet(line: str) -> bool:
    return bool(BULLET.match(line))


def strip_bullet(line: str) -> str:
    return BULLET.sub("", line).strip()


def word_count(text: str) -> int:
    return len(re.findall(r"[^\W_]+(?:[.'’+#/-][^\W_]+)*", text))


# --------------------------------------------------------------------------
# 2. Les titres de parties, en français et en anglais (sur texte normalisé)
# --------------------------------------------------------------------------
_AND = r"(?:et|and|&|/)"

HEADINGS = {
    "skills": re.compile(
        r"(?:(?:technical|key|core|main|professional|relevant|soft|hard) )?(?:skills?|competenc(?:es?|ies))"
        r"(?: (?:techniques?|cles?|professionnelles?|informatiques?|personnelles?))?"
        rf"(?: {_AND} [a-z ]+)?"
        r"|technologies|tech(?:nical)? stack|savoir[- ]faire|outils(?: maitrises)?"
        rf"|(?:tools|outils) {_AND} technologies"
    ),
    "experience": re.compile(
        r"(?:(?:professional|work|relevant|mes) )?experiences?(?: (?:professionnelles?|de travail))?"
        rf"(?: {_AND} (?:stages?|internships?|employment))?"
        r"|(?:employment|work|career) history|parcours professionnel|stages?|internships?"
        rf"|stages? {_AND} experiences?(?: professionnelles?)?"
    ),
    "education": re.compile(
        r"(?:academic )?education(?: history)?|academic (?:background|qualifications)|qualifications"
        r"|formations?(?: (?:academiques?|universitaires?|initiale))?|etudes(?: superieures)?|diplomes?"
        r"|(?:parcours|cursus) (?:academique|universitaire|scolaire)|cursus|scolarite"
    ),
    "other": re.compile(
        r"profile?|(?:professional |career )?summary|resume|about(?: me)?|a propos(?: de moi)?|objecti(?:f|ve)s?"
        r"|contacts?(?: information)?|coordonnees|informations? personnelles?|personal (?:details|information)"
        r"|(?:(?:academic|personal|key) )?projects?|projets?(?: (?:academiques?|personnels?|realises))?"
        r"|langues?|languages?|certifi(?:cations?|cats?|cates)|awards?|distinctions?|prix|honou?rs?"
        r"|(?:centres? d'|centers? of )?inter(?:ets?|ests?)|hobbies|loisirs|references?|publications?"
        r"|(?:activites?|activities|vie associative|benevolat|volunteer(?:ing| experience)?)[a-z ]*"
        rf"|leadership {_AND} [a-z ]+"
        r"|hackathons?|achievements?|realisations?"
    ),
}
_EXTRA = re.compile(rf" {_AND} (?:certifi(?:cations?|cats?|cates)|diplomes?|formations?|training|education)$")


def heading_of(line: str) -> Optional[str]:
    """Dit si la ligne est un titre de partie, et lequel."""
    text = re.sub(r"^[\W\d_]+|[\s:|.\-–—_]+$", "", normalize(line))
    if not text or len(text) > 60:
        return None
    for candidate in (text, _EXTRA.sub("", text)):
        for name, pattern in HEADINGS.items():
            if pattern.fullmatch(candidate):
                return name
    return None


def split_sections(lines: List[str]) -> Dict[str, List[str]]:
    """Range chaque ligne sous le dernier titre rencontré."""
    sections: Dict[str, List[str]] = {}
    current = None
    for line in lines:
        name, content = heading_of(line), None
        if is_bullet(line) and not line.isupper():
            name = None                             # « - Formations » dans une liste n'est pas un titre
        elif name == current == "experience" and normalize(line) in ("stage", "internship"):
            name = None                             # ici c'est l'intitulé d'un poste
        elif name is None and ":" in line:          # « Compétences : React, Node.js » sur une seule ligne
            before, after = line.split(":", 1)
            # « Technologies : React » dans une expérience reste une ligne de cette expérience
            if current != "skills" and after.strip() and re.search(r"skill|competenc", normalize(before)):
                name, content = heading_of(before), after.strip()
        if name is not None:
            current = name
            sections.setdefault(name, [])
            if content:
                sections[name].append(content)
        elif current is not None:
            sections[current].append(line)
    return sections


# --------------------------------------------------------------------------
# 3. Les dates (sur texte normalisé)
# --------------------------------------------------------------------------
_MONTH = (r"(?:janv?(?:ier|uary)?|fevr?(?:ier)?|feb(?:ruary)?|mar(?:s|ch)?|avr(?:il)?|apr(?:il)?|mai|may"
          r"|juin|june?|juil(?:let)?|july?|aout|aug(?:ust)?|sept?(?:embre|ember)?|oct(?:obre|ober)?"
          r"|nov(?:embre|ember)?|dec(?:embre|ember)?)\.?")
_YEAR = r"(?:19|20)\d{2}"
_DATE = rf"(?:(?:\d{{1,2}} )?{_MONTH} {_YEAR}|\d{{1,2}}[/.-]\d{{1,2}}[/.-]{_YEAR}|\d{{1,2}}[/.-]{_YEAR}|{_YEAR}[/.-]\d{{1,2}}(?!\d)|{_YEAR})"
_NOW = r"(?:present|current|now|today|ongoing|actuel(?:lement)?|en cours|aujourd'hui|(?:a )?ce jour|maintenant)"
_TO = r"\s*(?:-|–|—|→|to|until|a|au|jusqu'a|jusqu'au)\s*"

FULL_RANGE = re.compile(
    rf"(?<![\w]){_DATE}{_TO}(?:{_DATE}|{_NOW})(?!\w)"             # janvier 2023 - décembre 2023
    rf"|(?<![\w]){_MONTH}{_TO}{_MONTH} {_YEAR}(?!\w)"             # janvier - mars 2024
    rf"|(?<![\w])(?:depuis|since)(?: le)? {_DATE}(?!\w)"          # depuis janvier 2024
)
ANY_DATE = re.compile(rf"(?<![\w]){_DATE}(?!\w)")


def has_full_range(line: str) -> bool:
    return bool(FULL_RANGE.search(normalize(line)))


def has_date(line: str) -> bool:
    return bool(ANY_DATE.search(normalize(line)))


def without_dates(line: str) -> str:
    """Enlève les dates en gardant le reste tel quel (majuscules et accents compris)."""
    line = re.sub(r"\s+", " ", unicodedata.normalize("NFC", line).replace("’", "'")).strip()
    folded = normalize(line)
    if len(folded) != len(line):                    # caractère rare : les positions ne correspondent plus
        return line
    for pattern in (FULL_RANGE, ANY_DATE):
        for match in reversed(list(pattern.finditer(folded))):
            line = line[:match.start()] + " " + line[match.end():]
            folded = folded[:match.start()] + " " + folded[match.end():]
    line = re.sub(r"\b(?:[Dd]e|[Dd]u|[Ff]rom)\s*$", "", line)
    return re.sub(r"\s+", " ", line).strip(" ,;:|()-–—·•")


def is_place(text: str) -> bool:
    """« Tunis, Tunisie » : court, une virgule, pas de chiffre."""
    parts = [p.strip() for p in text.split(",")]
    return (len(parts) in (2, 3) and all(0 < len(p) <= 30 and len(p.split()) <= 3 for p in parts)
            and not re.search(r"\d", text) and all(p[0].isupper() for p in parts))


def is_place_or_date(line: str) -> bool:
    """Ligne qui ne contient qu'un lieu et/ou une date : « Tunis, Tunisie | 2020 - 2023 »."""
    if is_bullet(line):
        return False
    rest = [part for part in re.split(r"[|•·]", without_dates(line)) if part.strip()]
    return all(is_place(part.strip()) for part in rest)


# --------------------------------------------------------------------------
# 4. Découper la partie Expérience, poste par poste
# --------------------------------------------------------------------------
def starts_new_job(lines: List[str], i: int) -> bool:
    """Cette ligne ressemble-t-elle au titre d'un nouveau poste ?"""
    line = lines[i]
    if is_bullet(line) or is_place_or_date(line) or line.rstrip().endswith(".") or word_count(line) > 14:
        return False
    if not (line[0].isupper() or line[0].isdigit()):
        return False
    if " | " in line or has_full_range(line):
        return True
    following = lines[i + 1:i + 3]
    if following and is_place_or_date(following[0]):
        return True
    # titre, puis société, puis date (si la 2e ligne a un séparateur, c'est elle le titre)
    return (len(following) == 2 and word_count(line) <= 6
            and not is_bullet(following[0]) and word_count(following[0]) <= 6
            and not re.search(r" [-–—|@] | chez ", following[0])
            and is_place_or_date(following[1]) and has_date(following[1]))


def split_experiences(lines: List[str]) -> List[Dict[str, Any]]:
    """Renvoie une fiche par poste : a-t-il des dates complètes, combien de lignes de détail."""
    jobs: List[Dict[str, Any]] = []
    job: Optional[Dict[str, Any]] = None
    after_bullet = False

    def new_job() -> Dict[str, Any]:
        jobs.append({"title": None, "dated": False, "header_done": False, "details": []})
        return jobs[-1]

    for i, line in enumerate(lines):
        if is_bullet(line):
            job = job or new_job()
            job["details"].append(strip_bullet(line))
            job["header_done"] = after_bullet = True
            continue

        if is_place_or_date(line):
            # une date après des détails annonce le poste suivant (CV où la date vient avant le titre)
            if job is None or (job["details"] and has_date(line)):
                job = new_job()
                # « Développeur, Société X  2022 - 2023 » a la même forme qu'un lieu : on le garde comme titre
                job["title"] = without_dates(line) or None
            else:
                job["header_done"] = job["header_done"] or job["title"] is not None
            job["dated"] = job["dated"] or has_full_range(line)
            after_bullet = False
            continue

        if job is None or ((job["header_done"] or job["details"]) and starts_new_job(lines, i)):
            job = new_job()
            after_bullet = False
        if job["title"] is None and not job["details"]:
            job["title"] = line
        elif not job["header_done"] and word_count(line) <= 8:
            pass                                    # société, écrite sous le titre
        elif after_bullet:
            job["details"][-1] += " " + line.strip()  # suite d'une puce trop longue
            continue
        else:
            job["details"].append(line.strip())
            job["header_done"] = True
            continue
        job["dated"] = job["dated"] or has_full_range(line)

    for item in jobs:
        useful = {normalize(d) for d in item["details"] if word_count(d) >= MIN_DETAIL_WORDS}
        item["detail_count"] = len(useful)
    return jobs


# --------------------------------------------------------------------------
# 5. Compétences et contact
# --------------------------------------------------------------------------
def skill_key(name: str) -> str:
    """Même clé pour React, ReactJS et React.js, afin de ne pas compter les doublons."""
    key = normalize(name).strip(" .:-")
    key = re.sub(r"\s+v?\d+(?:\.\d+)*$", "", key)               # Python 3 -> python
    key = {"html5": "html", "css3": "css"}.get(key, key)
    key = re.sub(r"^(\w{2,})[ .]?js$", r"\1", key)              # node.js, nodejs -> node
    return re.sub(r"[ .\-_]", "", key)


def distinct_skills(parsed_data: Dict[str, Any], section: List[str]) -> List[str]:
    names: List[str] = []
    for item in parsed_data.get("skills") or []:
        if isinstance(item, dict):
            item = item.get("name")
        if isinstance(item, str):
            names.append(item)
    if not names:                                               # secours : on lit la partie Compétences
        for line in section:
            content = strip_bullet(line)
            content = content.split(":", 1)[1] if ":" in content else content
            names += re.split(r"[,;|•·]|\s/\s", content)
    found: Dict[str, str] = {}
    for name in names:
        name = name.strip(" .")
        if re.search(r"[^\W\d_]", name) and len(name.split()) <= MAX_SKILL_WORDS and len(name) <= 40:
            found.setdefault(skill_key(name), name)
    return list(found.values())


EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(
    r"(?<![\w/.+-])(?:"
    r"\(?(?:\+|00)\d{1,3}\)?(?:[\s.-]?\(?\d{1,4}\)?){2,6}"      # +216 20 123 456
    r"|0\d(?:[\s.-]?\d{2}){4}"                                  # 06 12 34 56 78
    r"|\d{2}[\s.-]?\d{3}[\s.-]?\d{3}"                           # 20 123 456
    r")(?![\w/])"
)


# --------------------------------------------------------------------------
# 6. La note
# --------------------------------------------------------------------------
SECTION_LABELS = {"skills": "Skills", "experience": "Experience", "education": "Education"}


def analyze_cv(
    text: str,
    parsed_data: Optional[Dict[str, Any]] = None,
    page_count: Optional[int] = None,
) -> Dict[str, Any]:
    parsed_data = parsed_data if isinstance(parsed_data, dict) else {}
    text = (text or "")[:MAX_CHARS]
    lines = [line.strip() for line in text.splitlines() if line.strip()]

    if not lines:   # CV scanné : pas de texte, donc pas de note (et surtout pas 0)
        return {
            "ats_score": None,
            "criteria": [],
            "issues": [{"key": "unreadable", "message": "No readable text was found in this CV.",
                        "points": None, "max": None}],
            "recommendations": [{"key": "unreadable", "points": None,
                                 "message": "Upload a PDF or Word file that contains real text, not a scan or a photo."}],
        }

    points: Dict[str, float] = {}
    issues: Dict[str, str] = {}
    advice: List[Dict[str, Any]] = []

    def advise(key: str, message: str, gain: float) -> None:
        advice.append({"key": key, "message": message, "points": round(gain, 2)})

    sections = split_sections(lines)

    # 1. Les trois parties
    missing = [name for name in SECTION_LABELS if not sections.get(name)]
    points["sections"] = POINTS_PER_SECTION * (len(SECTION_LABELS) - len(missing))
    if missing:
        labels = ", ".join(SECTION_LABELS[name] for name in missing)
        issues["sections"] = f"Missing section: {labels}." if len(missing) == 1 else f"Missing sections: {labels}."

    # 2 et 3. Descriptions et dates : une part des points par expérience correcte
    jobs = split_experiences(sections.get("experience", []))
    described = sum(job["detail_count"] >= MIN_DETAIL_LINES for job in jobs)
    dated = sum(job["dated"] for job in jobs)
    total = len(jobs)
    points["descriptions"] = MAX_POINTS["descriptions"] * described / total if total else 0
    points["dates"] = MAX_POINTS["dates"] * dated / total if total else 0
    if total == 0:
        issues["descriptions"] = "No experience to describe was found."
        issues["dates"] = "No experience dates were found."
    if total and described < total:
        issues["descriptions"] = f"{total - described} of {total} experience(s) have fewer than {MIN_DETAIL_LINES} detail lines."
        advise("descriptions", f"Describe each experience in at least {MIN_DETAIL_LINES} lines: what you did, "
               "and a result with a number if you have one.", MAX_POINTS["descriptions"] - points["descriptions"])
    if total and dated < total:
        issues["dates"] = f"{total - dated} of {total} experience(s) have no complete dates."
        advise("dates", "Add a start and end date to each experience, for example "
               "\"January 2023 - December 2023\" or \"January 2024 - Present\".", MAX_POINTS["dates"] - points["dates"])

    # 4. Compétences
    skills = distinct_skills(parsed_data, sections.get("skills", []))
    points["skills"] = min(MAX_POINTS["skills"], POINTS_PER_SKILL * len(skills))
    lost_skills = MAX_POINTS["skills"] - points["skills"]
    if lost_skills:
        needed = math.ceil(lost_skills / POINTS_PER_SKILL)
        issues["skills"] = f"Only {len(skills)} distinct skill(s) found." if skills else "No skills were found."
        if "skills" not in missing:
            advise("skills", f"Add at least {needed} more skill(s), separated by commas.", lost_skills)

    # Une partie absente fait aussi perdre les points qui en dépendent : un seul conseil, avec le vrai gain
    for name in missing:
        gain = POINTS_PER_SECTION
        message = f"Add a section titled \"{SECTION_LABELS[name]}\"."
        if name == "skills":
            gain += lost_skills
            message = "Add a section titled \"Skills\" with at least 5 skills, separated by commas."
        elif name == "experience":
            gain += MAX_POINTS["descriptions"] + MAX_POINTS["dates"]
            message = "Add a section titled \"Experience\". Internships and student projects count too."
        advise("sections", message, gain)

    # 5. Contact
    has_email, has_phone = bool(EMAIL.search(text)), bool(PHONE.search(text))
    points["contact"] = 5 * has_email + 5 * has_phone
    if not (has_email and has_phone):
        absent = " and ".join(n for n, ok in (("email", has_email), ("phone number", has_phone)) if not ok)
        issues["contact"] = f"Missing contact information: {absent}."
        advise("contact", f"Add your {absent} at the top of your CV.", MAX_POINTS["contact"] - points["contact"])

    # 6. Longueur
    pages = page_count if isinstance(page_count, int) and page_count > 0 else math.ceil(word_count(text) / WORDS_PER_PAGE)
    points["length"] = MAX_POINTS["length"] if pages <= MAX_PAGES else 0
    if pages > MAX_PAGES:
        issues["length"] = f"The CV has about {pages} pages."
        advise("length", "Shorten your CV to one or two pages.", MAX_POINTS["length"])

    advice.sort(key=lambda item: -item["points"])               # le conseil le plus utile d'abord
    return {
        "ats_score": round(sum(points.values()), 2),
        "criteria": [{"key": k, "points": round(points[k], 2), "max": m} for k, m in MAX_POINTS.items()],
        "issues": [{"key": k, "message": issues[k], "points": round(points[k], 2), "max": m}
                   for k, m in MAX_POINTS.items() if k in issues],
        "recommendations": advice,
    }
