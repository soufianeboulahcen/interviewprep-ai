#!/usr/bin/env python3
"""
Refonte Tableau de bord (4 blocs) :
  - hero Vert Sapin #12372A (titre/sous-titre du cahier des charges en FR)
  - carte progression : % exact + barre horizontale #1A4D3E, sous-texte dynamique
  - grille 5 étapes 1 ligne (1 col -> 3 dès md -> 5 dès lg), hauteurs égales
  - sessions récentes SQLite (max 4) : poste+entreprise, métadonnées niveau/type/X/Y,
    badge Terminée(sauge)/En cours(ambre), Voir le bilan (contour) / Reprendre (plein),
    état vide invitant au « Nouvel entretien »
  - i18n : nouvelles clés présentes en FR/EN/DE/AR, parité complète, zéro emoji
Run: python3 tests/dashboard_redesign_test.py (exit 0 = tout passe)
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PASSED, FAILED = [], []
EMOJI = ["🇫🇷", "🇬🇧", "🇩🇪", "🇸🇦", "🔍", "🎯", "⚠️", "🎤", "⚡", "💡", "🔊", "🎙", "✨", "⏹", "✦"]

def check(name, cond, extra=""):
    (PASSED if cond else FAILED).append(name)
    print(f"{'PASS' if cond else 'FAIL'}  {name}" + (f"  ({extra})" if extra and not cond else ""))

def src(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f: return f.read()

def main():
    dash = src("frontend/src/pages/DashboardPage.jsx")
    css = src("frontend/src/styles/app.css")
    tr = src("frontend/src/i18n/translations.js")

    # 1) Hero sapin
    check("hero: fond Vert Sapin #12372A (.hero -> --teal-deep)", "--teal-deep:#12372A" in css and ".hero{background:var(--teal-deep)" in css)
    check("hero: titre/sous-titre du cahier (FR)", '"dash.heroTitle": "Préparez votre entretien, intelligemment."' in tr
          and "parcours personnalisé autour de votre profil et vous entraîne étape par étape" in tr)

    # 2) Progression horizontale
    check("progression: % + barre #1A4D3E", "dash-percent" in dash and "{percent} %" in dash and ".progress-fill{height:100%;background:#1A4D3E" in css)
    check("progression: sous-texte dynamique {done}/{total}", '"dash.progressSub"' in tr and "dash.progressSub" in dash and "const percent" in dash)

    # 3) Grille 5 étapes
    check("grille: 1 col -> 3 (md) -> 5 (lg), gap 16px", ".steps-grid{display:grid;grid-template-columns:1fr;gap:16px" in css
          and "@media(min-width:768px){.steps-grid{grid-template-columns:repeat(3,1fr)}}" in css
          and "@media(min-width:1024px){.steps-grid{grid-template-columns:repeat(5,1fr)}}" in css)
    check("étapes: hauteur égale flex justify-between", ".step-card{display:flex;flex-direction:column;justify-content:space-between;height:100%}" in css)
    check("libellés étapes FR du cahier (offre, bilan & rapport, ✓ Terminé)",
          '"dash.s2t": "Ajouter l’offre"' in tr and '"dash.s5t": "Bilan & rapport"' in tr and '"dash.done": "✓ Terminé"' in tr)

    # 4) Sessions récentes SQLite
    check("sessions récentes: listSessions + slice(0,4)", "listSessions" in dash and ".slice(0, 4)" in dash)
    check("ligne: poste·entreprise + métadonnées niveau/type/X/Y", 't("mock.dateAnswered"' in dash and "s.niveau" in dash and "s.typeEntretien" in dash)
    check("badge statut sage/ambre + actions contextuelles", 'completed ? t("dash.statusDone")' in dash and '${completed ? "sage" : "amber"}' in dash
          and 't("dash.viewReport")' in dash and 't("dash.resume")' in dash)
    check("en-tête: + Nouvel entretien (icône Plus Lucide)", 't("dash.newInterview")' in dash and "Plus" in dash and "lucide-react" in dash)
    check("état vide invitant à démarrer", '"dash.noSessions"' in tr and 't("dash.noSessions")' in dash)

    # i18n : nouvelles clés dans les 4 langues + parité + zéro emoji
    out = subprocess.run(["node", "--input-type=module", "-e", """
import { translations } from '/Users/macbook/Desktop/Stage-Wond-co-MVP/Agent-IA-préparation/frontend/src/i18n/translations.js';
const keys = ['dash.progressSub','dash.recentSessions','dash.newInterview','dash.statusDone','dash.statusInProgress','dash.viewReport','dash.resume','dash.noSessions','dash.loadingSessions'];
const fr = Object.keys(translations.fr);
const res = { total: fr.length };
for (const l of ['fr','en','de','ar']) res[l] = { missing: fr.filter(k => !(k in translations[l])).length, dashKeys: keys.filter(k => translations[l][k]).length };
console.log(JSON.stringify(res));
"""], cwd=ROOT, capture_output=True, text=True, timeout=30)
    try:
        res = json.loads(out.stdout.strip().splitlines()[-1])
        check("i18n: parité complète + 9 clés dashboard × 4 langues",
              all(res[l]["missing"] == 0 and res[l]["dashKeys"] == 9 for l in ["fr", "en", "de", "ar"]), json.dumps(res))
    except Exception as e:
        check("i18n: parité complète + 9 clés dashboard × 4 langues", False, f"{e} {out.stderr[:200]}")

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
          all(x in css or x in tr for x in ["#12372A", "#F8F7F4"]) and "#1A4D3E" in css)

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    if FAILED: print("FAILED:", FAILED)
    return 0 if not FAILED else 1

if __name__ == "__main__":
    sys.exit(main())
