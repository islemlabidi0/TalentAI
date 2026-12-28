"""
Tests de la note ATS (M3).

cv_exemples/entrees.json contient ce que cv.js envoie au service pour les 6 CV fictifs :
le texte lu, les données extraites et le nombre de pages. Tout y est inventé.
"""

from __future__ import annotations

import json
import threading
import urllib.error
import urllib.request
from pathlib import Path

import pytest

from app import create_server
from ats import MAX_POINTS, analyze_cv, distinct_skills, has_full_range, split_experiences

ENTREES = json.loads((Path(__file__).parent / "cv_exemples" / "entrees.json").read_text(encoding="utf-8"))

# Notes données à la main dans cv_exemples/fiche_notation.xlsx, avant d'écrire le code
NOTES_A_LA_MAIN = {
    "cv1_reference.pdf": {"sections": 30, "descriptions": 20, "dates": 15, "skills": 15, "contact": 10, "length": 10},
    "cv2_sans_dates.pdf": {"sections": 30, "descriptions": 20, "dates": 0, "skills": 15, "contact": 10, "length": 10},
    "cv3_sans_competences.pdf": {"sections": 20, "descriptions": 20, "dates": 15, "skills": 0, "contact": 10, "length": 10},
    "cv4_deux_colonnes.pdf": {"sections": 30, "descriptions": 20, "dates": 15, "skills": 15, "contact": 10, "length": 10},
    "cv6_word.docx": {"sections": 30, "descriptions": 20, "dates": 15, "skills": 15, "contact": 10, "length": 10},
}


def noter(nom):
    entree = ENTREES[nom]
    return analyze_cv(entree["text"], entree["parsed_data"], entree["page_count"])


def points(resultat):
    return {c["key"]: c["points"] for c in resultat["criteria"]}


# ---------------------------------------------------------------- les 6 CV fictifs
@pytest.mark.parametrize("nom", NOTES_A_LA_MAIN)
def test_meme_note_que_la_fiche(nom):
    resultat = noter(nom)
    assert points(resultat) == NOTES_A_LA_MAIN[nom]
    assert resultat["ats_score"] == sum(NOTES_A_LA_MAIN[nom].values())


def test_cv_scanne_sans_note():
    resultat = noter("cv5_scanne.pdf")
    assert resultat["ats_score"] is None          # pas 0 : on ne sait pas noter ce CV
    assert resultat["issues"][0]["key"] == "unreadable"


# ---------------------------------------------------------------- règles générales
def test_grille_sur_100():
    assert sum(MAX_POINTS.values()) == 100


def test_meme_cv_meme_note():
    assert noter("cv1_reference.pdf") == noter("cv1_reference.pdf")


def test_nom_ne_change_pas_la_note():
    texte = ENTREES["cv1_reference.pdf"]["text"]
    assert analyze_cv(texte)["ats_score"] == analyze_cv(texte.replace("Sami Fictif", "Leila Inventée"))["ats_score"]


def test_aucune_donnee_personnelle_dans_la_reponse():
    reponse = json.dumps(noter("cv2_sans_dates.pdf"))
    for valeur in ("Sami", "sami.fictif@example.com", "+216"):
        assert valeur not in reponse


def test_un_conseil_pour_chaque_point_perdu():
    for nom in NOTES_A_LA_MAIN:
        resultat = noter(nom)
        assert sum(c["points"] for c in resultat["recommendations"]) == 100 - resultat["ats_score"]


def test_note_proportionnelle_au_nombre_d_experiences():
    texte = ENTREES["cv1_reference.pdf"]["text"].replace(" | Février 2023 - Décembre 2023", "")
    assert points(analyze_cv(texte))["dates"] == 7.5      # 1 expérience datée sur 2


def test_doublons_de_competences():
    assert distinct_skills({"skills": ["React", "React.js", "ReactJS", "CSS", "css3"]}, []) == ["React", "CSS"]
    assert distinct_skills({"skills": ["Je sais bien travailler en équipe"]}, []) == []


def test_longueur():
    texte = ENTREES["cv1_reference.pdf"]["text"]
    assert points(analyze_cv(texte, page_count=2))["length"] == 10
    assert points(analyze_cv(texte, page_count=3))["length"] == 0


# ---------------------------------------------------------------- dates
@pytest.mark.parametrize("texte", [
    "Janvier 2024 - Présent", "02/2023 – 12/2023", "Jan 2022 to Mar 2023", "2020 - 2023",
    "De janvier 2023 à décembre 2023", "Janvier - Mars 2024", "Depuis janvier 2024", "Sept. 2021 - à ce jour",
])
def test_dates_completes(texte):
    assert has_full_range(texte)


@pytest.mark.parametrize("texte", ["Janvier 2024", "2023", "Tunis, Tunisie", "Création de 12 écrans"])
def test_dates_incompletes(texte):
    assert not has_full_range(texte)


# ---------------------------------------------------------------- autres mises en page
def test_date_avant_le_titre_et_puce_sur_deux_lignes():
    postes = split_experiences([
        "01/2022 - 12/2023", "Data Analyst", "Société Gamma",
        "- Construction de tableaux de bord pour l'équipe commerciale et la", "direction générale du groupe",
        "- Nettoyage de 3 bases de données clients",
        "Depuis janvier 2024", "Data Engineer", "Société Delta", "- Mise en place de 5 pipelines de données",
    ])
    assert [(p["title"], p["dated"], p["detail_count"]) for p in postes] == [
        ("Data Analyst", True, 2), ("Data Engineer", True, 1)]


def test_sans_puces():
    postes = split_experiences([
        "Ingénieur logiciel", "Entreprise Epsilon", "Mars 2021 - Aujourd'hui",
        "Conception d'un module de facturation.", "Encadrement de deux stagiaires.",
        "Développeur PHP", "Entreprise Zeta", "Juin 2019 - Février 2021",
        "Maintenance d'un site de commerce.", "Migration de la base de données.",
    ])
    assert [(p["title"], p["dated"], p["detail_count"]) for p in postes] == [
        ("Ingénieur logiciel", True, 2), ("Développeur PHP", True, 2)]


def test_technologies_dans_une_experience_n_est_pas_un_titre():
    texte = "Experience\nDeveloper | Acme\n2020 - 2021\n- Built REST APIs\n- Technologies: React, Docker\nIntern | Beta\n2019 - 2020\n- Wrote unit tests daily\n- Fixed many bugs"
    assert points(analyze_cv(texte))["descriptions"] == 20


# ---------------------------------------------------------------- la route HTTP
@pytest.fixture()
def url():
    serveur = create_server("127.0.0.1", 0)
    threading.Thread(target=serveur.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{serveur.server_address[1]}/ats"
    serveur.shutdown()
    serveur.server_close()


def envoyer(url, corps):
    requete = urllib.request.Request(url, json.dumps(corps).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(requete, timeout=5) as reponse:
        return json.loads(reponse.read())


def test_route_ats(url):
    assert envoyer(url, ENTREES["cv2_sans_dates.pdf"])["ats_score"] == 85


def test_route_ats_sans_texte(url):
    with pytest.raises(urllib.error.HTTPError) as erreur:
        envoyer(url, {"parsed_data": {}})
    assert erreur.value.code == 400
