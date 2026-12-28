"""
TalentAI - M3 : fabrique les 6 CV fictifs qui servent à tester la note ATS.

Idée : on écrit UN CV complet (la référence), puis on change UNE seule chose
dans chaque version. Si la note bouge, on sait donc exactement pourquoi.

Tout est inventé : personne, sociétés, école, email (example.com est un domaine
réservé aux exemples) et téléphone (aucun numéro tunisien ne commence par 00).

Installation :  pip install reportlab python-docx pypdfium2 pillow
Lancement    :  python generer_cv.py      (réécrit les 6 CV à côté du script)
"""

import copy
import io
from pathlib import Path

import pypdfium2 as pdfium
from docx import Document
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
from PIL import Image, ImageFilter
from reportlab.lib.colors import HexColor
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from reportlab.platypus import (BaseDocTemplate, Frame, FrameBreak, HRFlowable,
                                PageTemplate, Paragraph, SimpleDocTemplate, Spacer)

DOSSIER = Path(__file__).resolve().parent
# Le lecteur PDF du projet (pdf-parse-fork) échoue sur les fichiers de moins de 4 Ko.
# Un vrai CV est toujours plus gros ; ici on évite la compression pour dépasser 4 Ko.
SANS_COMPRESSION = 0
BLEU = "#1F4E79"
GRIS = "#555555"

# --------------------------------------------------------------------------
# 1. Le contenu du CV de référence
# --------------------------------------------------------------------------
REFERENCE = {
    "nom": "Sami Fictif",
    "titre": "Développeur React junior",
    "contact": ["sami.fictif@example.com", "+216 00 000 000", "Tunis, Tunisie"],
    "liens": ["https://www.linkedin.com/in/cv-fictif-talentai",
              "https://github.com/cv-fictif-talentai"],
    "profil": "Développeur web junior avec trois ans de pratique sur React et Node.js. "
              "Je cherche un poste où je peux construire des interfaces claires et bien testées.",
    "competences": ["JavaScript", "TypeScript", "React", "Node.js", "Express.js",
                    "PostgreSQL", "HTML", "CSS", "Git", "Docker"],
    "experiences": [
        {"poste": "Développeur React", "societe": "Alpha Web Fictif",
         "lieu": "Tunis, Tunisie", "dates": "Janvier 2024 - Présent",
         "taches": [
             "Création de 12 écrans React pour une application de réservation",
             "Réduction du temps de chargement de 4 à 2 secondes",
             "Écriture de 80 tests automatiques avec Jest",
         ]},
        {"poste": "Développeur web stagiaire", "societe": "Studio Beta Fictif",
         "lieu": "Ariana, Tunisie", "dates": "Février 2023 - Décembre 2023",
         "taches": [
             "Développement d'une API Express.js reliée à PostgreSQL",
             "Correction de 35 anomalies signalées par les utilisateurs",
         ]},
    ],
    "formations": [
        {"diplome": "Licence en Informatique", "ecole": "Institut Fictif des Technologies",
         "lieu": "Tunis, Tunisie", "dates": "2020 - 2023"},
    ],
    "langues": ["Arabe : langue maternelle", "Français : courant", "Anglais : intermédiaire"],
}


# --------------------------------------------------------------------------
# 2. Les versions avec UN seul défaut
# --------------------------------------------------------------------------
def sans_dates(cv):
    """CV 2 : on enlève les dates des expériences (celles des études restent)."""
    cv = copy.deepcopy(cv)
    for exp in cv["experiences"]:
        exp["dates"] = ""
    return cv


def sans_competences(cv):
    """CV 3 : on enlève la partie Compétences."""
    cv = copy.deepcopy(cv)
    cv["competences"] = []
    return cv


# --------------------------------------------------------------------------
# 3. Fabrication des PDF
# --------------------------------------------------------------------------
def style(nom, taille, **options):
    return ParagraphStyle(nom, fontName=options.pop("police", "Helvetica"), fontSize=taille,
                          leading=options.pop("interligne", taille * 1.35),
                          alignment=TA_LEFT, **options)


NOM = style("nom", 22, police="Helvetica-Bold", textColor=HexColor(BLEU))
TITRE = style("titre", 13, textColor=HexColor(GRIS), spaceAfter=4)
TEXTE = style("texte", 11)
SECTION = style("section", 12, police="Helvetica-Bold", textColor=HexColor(BLEU),
                spaceBefore=12, spaceAfter=2, keepWithNext=1)
POSTE = style("poste", 11, police="Helvetica-Bold", spaceBefore=6, keepWithNext=1)
DETAIL = style("detail", 10.5, textColor=HexColor(GRIS), spaceAfter=2, keepWithNext=1)
PUCE = style("puce", 11, leftIndent=14, bulletIndent=3)


def ligne(*morceaux):
    """Assemble les morceaux non vides avec une barre : « Tunis | 2020 - 2023 »."""
    return " | ".join(m for m in morceaux if m)


def section(titre):
    return [Paragraph(titre, SECTION),
            HRFlowable(width="100%", thickness=0.8, color=HexColor(BLEU), spaceAfter=4)]


def bloc_profil(cv):
    return section("PROFIL") + [Paragraph(cv["profil"], TEXTE)]


def bloc_competences(cv, separateur=", "):
    if not cv["competences"]:
        return []
    if separateur is None:      # une compétence par ligne (version deux colonnes)
        return section("COMPÉTENCES") + [Paragraph(c, TEXTE) for c in cv["competences"]]
    return section("COMPÉTENCES") + [Paragraph(separateur.join(cv["competences"]), TEXTE)]


def bloc_experiences(cv):
    blocs = section("EXPÉRIENCE PROFESSIONNELLE")
    for exp in cv["experiences"]:
        blocs.append(Paragraph(ligne(exp["poste"], exp["societe"]), POSTE))
        blocs.append(Paragraph(ligne(exp["lieu"], exp["dates"]), DETAIL))
        blocs += [Paragraph(t, PUCE, bulletText="•") for t in exp["taches"]]
    return blocs


def bloc_formation(cv):
    blocs = section("FORMATION")
    for f in cv["formations"]:
        blocs.append(Paragraph(ligne(f["diplome"], f["ecole"]), POSTE))
        blocs.append(Paragraph(ligne(f["lieu"], f["dates"]), DETAIL))
    return blocs


def bloc_langues(cv):
    return section("LANGUES") + [Paragraph(l, TEXTE) for l in cv["langues"]]


def pdf_une_colonne(cv, chemin):
    contenu = [Paragraph(cv["nom"], NOM), Paragraph(cv["titre"], TITRE),
               Paragraph(ligne(*cv["contact"]), TEXTE)]
    contenu += [Paragraph(lien, TEXTE) for lien in cv["liens"]]
    contenu += (bloc_profil(cv) + bloc_competences(cv) + bloc_experiences(cv)
                + bloc_formation(cv) + bloc_langues(cv))
    SimpleDocTemplate(str(chemin), pagesize=A4, title="CV fictif de test", author="TalentAI M3",
                      pageCompression=SANS_COMPRESSION,
                      leftMargin=2 * cm, rightMargin=2 * cm,
                      topMargin=1.8 * cm, bottomMargin=1.8 * cm).build(contenu)


def pdf_deux_colonnes(cv, chemin):
    """CV 4 : même contenu, avec une colonne étroite à gauche et le reste à droite."""
    largeur, hauteur = A4
    gauche = Frame(1.2 * cm, 1.5 * cm, 5.8 * cm, hauteur - 3 * cm, id="gauche")
    droite = Frame(7.6 * cm, 1.5 * cm, largeur - 8.8 * cm, hauteur - 3 * cm, id="droite")

    def fond(c, _doc):
        c.setFillColor(HexColor("#EAF1F8"))
        c.rect(0, 0, 7.3 * cm, hauteur, stroke=0, fill=1)

    petit = style("petit", 10, splitLongWords=1)
    contenu = section("CONTACT") + [Paragraph(x, petit) for x in cv["contact"]]
    contenu += [Paragraph(lien.replace("https://www.", "").replace("https://", ""), petit)
                for lien in cv["liens"]]
    contenu += bloc_competences(cv, separateur=None) + bloc_langues(cv)
    contenu += [FrameBreak(), Paragraph(cv["nom"], NOM), Paragraph(cv["titre"], TITRE)]
    contenu += bloc_profil(cv) + bloc_experiences(cv) + bloc_formation(cv)

    doc = BaseDocTemplate(str(chemin), pagesize=A4, title="CV fictif de test", author="TalentAI M3",
                          pageCompression=SANS_COMPRESSION)
    doc.addPageTemplates(PageTemplate(id="deux", frames=[gauche, droite], onPage=fond))
    doc.build(contenu)


def pdf_scanne(source, chemin):
    """CV 5 : on photographie le CV 1. Le PDF contient une image, donc aucun texte."""
    page = pdfium.PdfDocument(str(source))[0]
    image = page.render(scale=150 / 72).to_pil().convert("L")
    image = image.rotate(0.7, expand=False, fillcolor=255, resample=Image.BICUBIC)
    image = image.filter(ImageFilter.GaussianBlur(0.5)).point(lambda v: min(247, v + 12))
    tampon = io.BytesIO()
    image.save(tampon, "JPEG", quality=75)
    tampon.seek(0)
    c = canvas.Canvas(str(chemin), pagesize=A4)
    c.setTitle("CV fictif de test (scan)")
    c.drawImage(ImageReader(tampon), 0, 0, *A4)
    c.save()


# --------------------------------------------------------------------------
# 4. Fabrication du Word (même contenu que le CV 1)
# --------------------------------------------------------------------------
def word(cv, chemin):
    doc = Document()
    page = doc.sections[0]
    page.page_width, page.page_height = Cm(21), Cm(29.7)
    page.left_margin = page.right_margin = Cm(2)
    page.top_margin = page.bottom_margin = Cm(1.8)
    doc.core_properties.title = "CV fictif de test"
    doc.core_properties.author = "TalentAI M3"

    def regler(nom_style, taille, gras=False, couleur=None, avant=0, apres=0):
        s = doc.styles[nom_style]
        s.font.name, s.font.size, s.font.bold = "Arial", Pt(taille), gras
        # sans cette ligne, Word garde la police du thème pour les titres
        polices = s.element.get_or_add_rPr().get_or_add_rFonts()
        for cle in list(polices.attrib):
            if "Theme" in cle:
                del polices.attrib[cle]
        if couleur:
            s.font.color.rgb = RGBColor.from_string(couleur.lstrip("#"))
        s.paragraph_format.space_before = Pt(avant)
        s.paragraph_format.space_after = Pt(apres)

    regler("Normal", 11, apres=2)
    regler("Title", 22, True, BLEU)
    regler("Heading 1", 12, True, BLEU, avant=12, apres=4)
    regler("Heading 2", 11, True, "#000000", avant=6)
    regler("List Bullet", 11)
    # le style Titre de Word ajoute un trait sous le nom : on l'enlève
    for trait in doc.styles["Title"].element.findall(f".//{qn('w:pBdr')}"):
        trait.getparent().remove(trait)

    def detail(texte):
        run = doc.add_paragraph().add_run(texte)
        run.font.color.rgb = RGBColor.from_string(GRIS.lstrip("#"))

    doc.add_paragraph(cv["nom"], style="Title")
    detail(cv["titre"])
    doc.add_paragraph(ligne(*cv["contact"]))
    for lien in cv["liens"]:
        doc.add_paragraph(lien)

    doc.add_heading("PROFIL", 1)
    doc.add_paragraph(cv["profil"])
    doc.add_heading("COMPÉTENCES", 1)
    doc.add_paragraph(", ".join(cv["competences"]))
    doc.add_heading("EXPÉRIENCE PROFESSIONNELLE", 1)
    for exp in cv["experiences"]:
        doc.add_heading(ligne(exp["poste"], exp["societe"]), 2)
        detail(ligne(exp["lieu"], exp["dates"]))
        for tache in exp["taches"]:
            doc.add_paragraph(tache, style="List Bullet")
    doc.add_heading("FORMATION", 1)
    for f in cv["formations"]:
        doc.add_heading(ligne(f["diplome"], f["ecole"]), 2)
        detail(ligne(f["lieu"], f["dates"]))
    doc.add_heading("LANGUES", 1)
    for langue in cv["langues"]:
        doc.add_paragraph(langue)
    doc.save(str(chemin))


# --------------------------------------------------------------------------
# 5. On lance tout
# --------------------------------------------------------------------------
if __name__ == "__main__":
    cv1 = DOSSIER / "cv1_reference.pdf"
    pdf_une_colonne(REFERENCE, cv1)
    pdf_une_colonne(sans_dates(REFERENCE), DOSSIER / "cv2_sans_dates.pdf")
    pdf_une_colonne(sans_competences(REFERENCE), DOSSIER / "cv3_sans_competences.pdf")
    pdf_deux_colonnes(REFERENCE, DOSSIER / "cv4_deux_colonnes.pdf")
    pdf_scanne(cv1, DOSSIER / "cv5_scanne.pdf")
    word(REFERENCE, DOSSIER / "cv6_word.docx")
    for fichier in sorted(DOSSIER.glob("cv[1-6]_*")):
        print(f"{fichier.name:<28} {fichier.stat().st_size / 1024:6.0f} Ko")
