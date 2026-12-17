# Badminton — Suivi de matchs

Application web mobile-first, **100 % statique et hors-ligne**, pour noter ses matchs de badminton après une séance : résultat, partenaire, adversaires et commentaire libre.

- HTML + CSS + JavaScript vanilla (modules ES), **aucune dépendance, aucun framework, aucune étape de build**.
- Aucun backend, aucune authentification, aucune donnée envoyée sur Internet.
- Installable comme **PWA** (Android, iPhone et ordinateur) et utilisable sans réseau.
- Les données restent **uniquement dans le `localStorage` de l'appareil**, sous la clé `bt_matches`.

## Tester en local

Un serveur local est nécessaire (les modules ES et le service worker ne fonctionnent pas en `file://`) :

```bash
# Option 1 (Python, déjà installé sur macOS/Linux)
python3 -m http.server 8080

# Option 2
npx serve .
```

Ouvrir ensuite <http://localhost:8080>. `localhost` est considéré comme sécurisé : le service worker et l'installation PWA y fonctionnent. Pour tester sur un téléphone du réseau local, utilisez plutôt un hébergement HTTPS.

## Déployer

### GitHub Pages

1. Pousser le dépôt sur GitHub (branche `main`).
2. Dans le dépôt : **Settings → Pages → Build and deployment → Deploy from a branch**.
3. Choisir la branche `main` et le dossier `/ (root)`, puis enregistrer.
4. L'app sera disponible sur `https://<utilisateur>.github.io/<nom-du-depot>/` après quelques minutes.

Tous les chemins sont relatifs (`./`), l'application fonctionne donc aussi dans un sous-dossier.

### Netlify

1. Créer un nouveau site depuis le dépôt GitHub, ou glisser-déposer le dossier du projet dans Netlify Drop.
2. **Build command** : laisser vide. **Publish directory** : `.` (racine).
3. Netlify fournit automatiquement HTTPS.

> **HTTPS est obligatoire** pour installer la PWA et pour que le service worker soit actif en dehors de `localhost`.

## Installer sur le téléphone

- **Android (Chrome)** : ouvrir l'adresse HTTPS → menu **⋮** → **Installer l'application** (ou « Ajouter à l'écran d'accueil »).
- **iPhone (Safari)** : ouvrir l'adresse HTTPS → bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.

L'application s'ouvre ensuite en plein écran, sans barre d'adresse, et fonctionne hors-ligne.

## Données et sauvegarde

- Les matchs sont enregistrés **immédiatement** dans le stockage local de l'appareil, sans compte ni synchronisation.
- **Les données sont locales à l'appareil et au navigateur** : elles ne suivent pas automatiquement d'un téléphone à l'autre, et peuvent être perdues si l'on efface les données du site, désinstalle le navigateur ou change d'appareil.
- **Exportez régulièrement** votre historique : onglet **Historique → Exporter (JSON)**. Le fichier téléchargé contient tout l'historique.
- **Importer (JSON)** permet de restaurer une sauvegarde, au choix en **fusionnant** (les matchs déjà présents sont ignorés, les nouveaux ajoutés) ou en **remplaçant** tout l'historique, après confirmation et validation du format.
- **Copier en texte** copie l'historique au format texte, groupé par date, par exemple :

```text
mar 15 déc
Loss with Axel against Raymond & N. Berkouk (commentaire)
Win with Jeanne vs. Raymond & Emma (commentaire)
```

- Si le contenu du stockage local est corrompu, l'application ne l'écrase pas : elle propose de **télécharger le JSON brut** avant toute réinitialisation.

Format d'une sauvegarde JSON : un tableau de matchs.

```json
[
  {
    "id": "uuid",
    "date": "2026-12-15",
    "result": "win",
    "partners": ["Jeanne"],
    "opponents": ["Raymond", "Emma"],
    "comment": "Bons services courts, attention aux amortis.",
    "createdAt": "2026-12-15T20:15:00.000Z"
  }
]
```

## Structure

```text
index.html              Écran de saisie (par défaut) + écran Historique
style.css               Styles mobile-first, mode sombre automatique, safe areas
app.js                  Logique : stockage, autocomplétion, historique, import/export
manifest.webmanifest    Manifest PWA (standalone, icônes, thème)
sw.js                   Service worker cache-first (fonctionnement hors-ligne)
icons/                  Icônes 192/512 + versions maskable
scripts/generate-icons.mjs  Script Node sans dépendance pour régénérer les icônes
```

Pour régénérer les icônes après modification du dessin :

```bash
node scripts/generate-icons.mjs
```

Après une modification des fichiers de l'application, incrémenter `CACHE_VERSION` dans `sw.js` pour que les appareils déjà installés récupèrent la nouvelle version.
