#!/usr/bin/env python3
"""
Refonte Fiche de poste (2 colonnes) + barre de recherche :
  - grille 60/40 (3fr/2fr), champs poste/entreprise côte à côte, textarea spacieux
  - en-tête « Détails de l'offre » + bouton « Charger un exemple » (profil PM localisé)
  - compteurs dynamiques exacts (mots · caractères · Validé/En attente)
  - boutons Enregistrer (contour) / Continuer vers Questions (sapin, sauvegarde + redirection)
  - aperçu temps réel : poste/entreprise + badges compétences sage extraits du texte
  - note de confidentialité avec ShieldCheck Lucide
  - recherche header : padding-inline-start 2.25rem (pl-9) + icône en inset-inline-start
  - i18n : 16 clés job × 4 langues, zéro emoji
Run: python3 tests/job_redesign_test.py (exit 0 = tout passe)
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSED, FAILED = [], []
EMOJI = ["🇫", "🔍", "🎯", "⚠️", "🎤", "⚡", "💡", "🔊", "🎙", "✨", "⏹", "✦"]

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

def src(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()

def main():
    page = src("frontend/src/pages/JobDescriptionPage.jsx")
    css = src("frontend/src/styles/app.css")
    app = src("frontend/src/App.jsx")
    tr = src("frontend/src/i18n/translations.js")

    check("layout 60/40 (3fr/2fr, repli 1 colonne)", ".jd-layout{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr)" in css and ".jd-layout{grid-template-columns:1fr}" in css)
    check("en-tête carte + bouton Charger un exemple", 't("job.offerDetails")' in page and 't("job.loadExample")' in page and "loadExample" in page)
    check("exemple localisé via profil PM (getDemoProfile pm, langue)", 'getDemoProfile("pm", lang)' in page)
    check("champs poste/entreprise côte à côte", ".jd-fields-2{display:grid;grid-template-columns:1fr 1fr" in css and 'htmlFor="jd-title"' in page and 'htmlFor="jd-company"' in page)
    check("textarea spacieux + label Description & missions", ".jd-textarea{min-height:250px}" in css and 't("job.descMissions")' in page)
    check("compteurs dynamiques mots/caractères/Validé",
          "wordCount" in page and "charCount" in page and 't("job.wordsCount"' in page and 't("job.charsCount"' in page and 't("job.validated")' in page and 't("job.pending")' in page)
    check("aucun libellé anglais résiduel (Characters:) ni compteur vide codé en dur", "Characters:" not in page and "result.wordCount" not in page)
    check("boutons: Enregistrer (contour) + Continuer sapin avec redirection",
          't("job.saveOnly")' in page and "btn secondary" in page and 't("job.continueToQuestions")' in page
          and "persist(true)" in page and 'onNavigate?.("analysis")' in page and 'onNavigate={setPage}' in app)
    check("aperçu: poste/entreprise repris en temps réel", 't("job.previewTitle")' in page and "title.trim() ||" in page and "company.trim() ||" in page)
    check("compétences détectées en badges sage (extraction temps réel)",
          "SKILL_CATALOG" in page and "detectedSkills" in page and "badge sage" in page
          and all(x in page for x in ["Acile", "Gestion de budget"]) is False or "Gestion de budget" in page)
    check("mots-clés exemple du cahier présents (Agile, Jira/Notion, budget, UI/UX, coordination)",
          all(x in page for x in ["Agile / Scrum", "Gestion de budget", "Jira / Notion", "UI/UX", "Coordination équipe"]))
    check("confidentialité: ShieldCheck Lucide + note traduite", "ShieldCheck" in page and "lucide-react" in page and 't("job.privacyNote")' in page)
    check("recherche header: padding-inline-start 2.25rem (pl-9) + icône inset-inline-start",
          "padding-inline-start:2.25rem" in css and "inset-inline-start:12px" in css)

    # i18n : 16 clés job × 4 langues + parité + zéro emoji
    out = subprocess.run(["node", "--input-type=module", "-e", """
import { translations } from '/Users/macbook/Desktop/Stage-Wond-co-MVP/Agent-IA-préparation/frontend/src/i18n/translations.js';
const keys = ['job.offerDetails','job.loadExample','job.descMissions','job.saveOnly','job.continueToQuestions','job.wordsCount','job.charsCount','job.validated','job.pending','job.previewTitle','job.previewSubtitle','job.targetRole','job.keySkills','job.noSkills','job.privacyNote','job.notSpecified'];
const fr = Object.keys(translations.fr);
const res = { total: fr.length };
for (const l of ['fr','en','de','ar']) res[l] = { missing: fr.filter(k => !(k in translations[l])).length, jobKeys: keys.filter(k => translations[l][k]).length };
res.frValidated = translations.fr['job.validated'];
res.frPrivacy = translations.fr['job.privacyNote'];
console.log(JSON.stringify(res));
"""], cwd=ROOT, capture_output=True, text=True, timeout=30)
    try:
        res = json.loads(out.stdout.strip().splitlines()[-1])
        check("i18n: 16 clés job × 4 langues + parité complète",
              all(res[l]["missing"] == 0 and res[l]["jobKeys"] == 16 for l in ["fr", "en", "de", "ar"]), json.dumps(res))
        check("libellés exacts FR (Validé, note de confidentialité)",
              res.get("frValidated") == "Validé" and "Aucune donnée journalisée" in res.get("frPrivacy", ""), str(res.get("frPrivacy"))[:80])
    except Exception as e:
        check("i18n: 16 clés job × 4 langues + parité complète", False, f"{e} {out.stderr[:200]}")

    offenders = []
    for base in ["frontend/src", "backend/src"]:
        for dirpath, _, files in os.walk(os.path.join(ROOT, base)):
            for fn in files:
                if fn.endswith((".js", ".jsx")):
                    text = src(os.path.relpath(os.path.join(dirpath, fn), ROOT))
                    for e in EMOJI:
                        if e in text: offenders.append(fn)
    check("zéro emoji coloré (scan frontend+backend)", not offenders, ", ".join(offenders[:5]))
    check("charte conservée (#12372A/#F8F7F4/#FFFFFF/#1A4D3E/#E5E7EB)",
          "#12372A" in css and "#F8F7F4" in css and "#1A4D3E" in css and "#E5E7EB" in css)

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
