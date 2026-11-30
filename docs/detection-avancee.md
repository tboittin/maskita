# Détection avancée des noms (prototype MSK-004)

Seconde page, `ner.html`, qui ajoute à Maskita la détection des noms de
personnes, de lieux et d'établissements par un modèle local. Il y a un modèle
par langue de document (voir « Langue du document ») :

| Langue | Modèle | Licence | Taille (quantifié) |
|---|---|---|---|
| français | [CamemBERT-NER](https://huggingface.co/Xenova/camembert-ner) | MIT | 114 Mo |
| anglais | [deid-BERT i2b2](https://huggingface.co/onnx-community/deid_bert_i2b2-ONNX) (conversion ONNX de `obi/deid_bert_i2b2`) | MIT | 109 Mo |

La page par défaut (`index.html`) ne change pas : `connect-src 'none'`,
aucune requête.

Le modèle n'est ni dans le dépôt ni servi par le site. Une troisième page,
`installer-modele.html`, le télécharge **directement depuis Hugging Face** dans
le navigateur de l'utilisateur, une seule fois. Voir « Installation du modèle ».

## Lancer en local

```bash
pnpm install
pnpm moteur      # copie le moteur WebAssembly dans public/ort/
pnpm dev         # puis ouvrir http://localhost:5173/ner.html
```

Le dossier `public/ort/` est ignoré par git. Au premier passage, `ner.html`
renvoie vers `installer-modele.html` pour installer le modèle.

## Langue du document

C'est la langue du **texte** qui compte, pas celle de l'interface : un
rapport anglais lu par une interface française passe par le modèle anglais.

- Au départ, la page prend la langue de l'interface.
- Quand un document est déposé, `src/ner/langue.ts` compte les petits mots
  les plus fréquents de chaque langue (articles, prépositions, pronoms). Si
  une langue l'emporte nettement (au moins deux fois plus de mots, et au
  moins cinq en tout), elle est choisie et la page l'indique (« Détectée dans
  le document »). Sinon la langue ne change pas.
- Un menu « Langue du document » permet toujours de corriger.
- Si la détection est déjà activée, changer de langue charge l'autre modèle.
  Le worker ne garde qu'un modèle en mémoire à la fois.
- Si le modèle de la langue choisie n'est pas installé, la page renvoie vers
  `installer-modele.html?langue=…`, qui le montre en premier.

Le modèle anglais a été choisi le 30/11/2026 parmi quatre candidats, sur trois
rapports fictifs en anglais (fichiers du projet, `tests/msk-en/`). Entraîné à
dé-identifier des notes cliniques, il a trouvé toutes les personnes sans
proposer de noms de tests (Beck, Rey, Wechsler, Boston). Le modèle généraliste
`Xenova/bert-base-NER` trouvait autant de personnes mais proposait ces noms de
tests. Point faible connu : il rate des lieux hors contexte médical (une
autoroute, une ville citée en passant).

Ses étiquettes sont au format BILOU (`B-`, `I-`, `L-`, `U-`) et propres au
domaine médical. `normaliserEtiquette` (`src/ner/regroupement.ts`) les ramène
à celles de CamemBERT-NER : PATIENT et STAFF → PER, LOC → LOC, HOSP et
PATORG → ORG. Les autres (DATE, AGE, PHONE, ID, EMAIL…) sont ignorées : les
règles de Maskita s'en chargent déjà.

## Installation du modèle

Trois pages, trois règles de sécurité :

| Page | Reçoit un document ? | Peut contacter |
|---|---|---|
| `index.html` | oui | rien (`connect-src 'none'`) |
| `ner.html` | oui | le site seulement (`connect-src 'self'`) |
| `installer-modele.html` | **jamais** | le site, `huggingface.co` et `*.hf.co` |

1. `ner.html` regarde quels modèles sont rangés dans le navigateur (Cache API,
   stockage `maskita-modele-ner-v1`, un dossier par modèle). Si celui de la
   langue du document manque, elle affiche un lien vers
   `installer-modele.html`.
2. `installer-modele.html` propose chaque modèle séparément : on n'installe
   que celui de la langue de ses documents. Elle télécharge les cinq fichiers
   du modèle depuis Hugging Face
   (`src/installation/installer.ts`), sans cookie ni adresse de provenance.
   Chaque fichier n'est rangé qu'après vérification de sa taille et de son
   empreinte SHA-256. Un fichier différent est refusé.
3. De retour sur `ner.html`, le Web Worker relit le modèle dans le stockage
   (`cacheVerifie` dans `src/ner/modele.ts`) et **revérifie les empreintes à
   chaque chargement**. Un fichier abîmé est supprimé et la page redemande
   l'installation.

Pourquoi deux pages : un document n'existe qu'en mémoire, dans la page où il
est déposé. La page qui peut joindre Hugging Face n'en voit donc jamais, et la
page qui en voit ne peut pas joindre Hugging Face, même si une bibliothèque
était piégée. Les deux pages ne partagent que le stockage du modèle.

Limites connues :

- Hugging Face voit l'adresse IP de la personne qui installe le modèle.
- Si Hugging Face est indisponible, retire le modèle ou change ses serveurs de
  distribution hors de `*.hf.co`, l'installation échoue avec un message. Les
  navigateurs où le modèle est déjà installé ne sont pas touchés.
- Le navigateur peut vider son stockage (Safari après quelques semaines sans
  visite, navigation privée) : il faut alors réinstaller.

## Compatibilité des navigateurs

Avant tout téléchargement, `src/ner/compatibilite.ts` vérifie que le navigateur
sait faire tourner le modèle : WebAssembly présent, instructions SIMD
disponibles, Web Workers. Sinon, la page explique pourquoi et ne télécharge
rien. Cas connus : navigateurs d'avant 2023 environ, Mode Isolement d'Apple
(WebAssembly désactivé). Si l'appareil annonce moins de 4 Go de mémoire
(Chrome seulement), un avertissement conseille un ordinateur, sans bloquer.

Le moteur WebAssembly existe en deux variantes, toutes deux copiées dans
`public/ort/` : transformers.js choisit la variante simple pour Safari < 26 et
« asyncify » ailleurs. Le worker garde ce choix et remplace seulement l'adresse
du CDN par `/ort/`.

Non vérifié faute d'appareil : Safari (Mac, iPhone, iPad), mobiles d'entrée de
gamme, réseaux d'entreprise qui filtrent les gros fichiers binaires.

## Vérification du modèle

`src/ner/modele.ts` décrit chaque modèle (`MODELE_FR`, `MODELE_EN`) avec une
**version figée** (`revision`, commit du dépôt Hugging Face, pas `main` :
`8e19882…` pour le français, `83055e3…` pour l'anglais) et, pour chaque
fichier, sa taille et son empreinte SHA-256. L'empreinte du fichier ONNX est
celle que publie Hugging Face. Le moteur WebAssembly vient de npm, vérifié par
`pnpm-lock.yaml`, et reste servi par le site.

Pour changer de version d'un modèle : mettre à jour `revision`, les
empreintes et les tailles dans `src/ner/modele.ts`. Pour ajouter une langue :
une nouvelle entrée dans `MODELES`, ses mots outils dans `src/ner/langue.ts`
et ses textes dans `src/i18n`. Si le format de rangement change,
changer aussi `NOM_STOCKAGE`.

## Tests

- Tests unitaires (`pnpm test`) : description et vérification du modèle,
  installation (fichier modifié, tronqué, trop gros, panne réseau, stockage
  plein), page d'installation, hook, panneaux, regroupement des entités.
- Tests e2e (`e2e/installation-modele.spec.ts`), toujours lancés, avec
  Hugging Face simulé : CSP de la page d'installation, envoi vers un autre
  site bloqué, `ner.html` incapable de joindre Hugging Face, fichier modifié
  refusé, panne signalée.
- `e2e/detection-avancee.spec.ts` vérifie aussi la détection de la langue
  d'un document anglais et le menu de correction.
- Parcours complet avec le **vrai** Hugging Face (2 × 110 Mo téléchargés),
  sauté par défaut : `MODELE_E2E=1 pnpm test:e2e`. Il installe les deux
  modèles, vérifie que seuls `huggingface.co` et `*.hf.co` ont été contactés,
  lance une détection en français puis en anglais sans aucune requête
  externe (le nom de test « Beck » n'est pas proposé), puis abîme un fichier
  du stockage et vérifie qu'il est rejeté.

## En ligne (Vercel)

Vercel lance le script `vercel-build` de `package.json` à la place de
`build` : il copie le moteur WebAssembly, puis construit le site. Le modèle
ne passe plus par Vercel, ni à la construction ni au téléchargement.

## Fonctionnement

1. Le modèle installé, l'utilisateur clique sur « Activer la détection
   avancée ». Avant ce clic, rien n'est chargé.
2. Un Web Worker (`src/ner/worker.ts`) relit le modèle dans le stockage du
   navigateur (`env.allowRemoteModels = false` : jamais depuis Hugging Face)
   et charge le moteur WebAssembly depuis `/ort/` (jamais depuis un CDN).
3. À l'analyse, le texte est découpé par paragraphes, et les paragraphes longs
   en morceaux d'au plus 1 000 caractères (les deux modèles lisent au plus
   512 jetons).
4. Les jetons renvoyés par le modèle sont replacés dans le texte et regroupés
   en entités (`src/ner/regroupement.ts`). PER devient PERSONNE, LOC devient
   LIEU, ORG devient ETABLISSEMENT ; MISC est écarté, ainsi que les entités de
   score moyen inférieur à 0,5.
5. Les entités arrivent dans l'écran de revue comme **suggestions** : rien
   n'entre dans la clé sans un clic « Accepter ». Une valeur acceptée devient
   un pseudo comme un ajout manuel : même format de clé `.key.json`.

## Mesures (pour MSK-005)

La console du navigateur affiche :

- `[Maskita NER] modèle chargé en … ms`
- `[Maskita NER] analyse : … ms, … morceaux, … entités`, suivi d'un tableau des
  entités (étiquette, valeur, score).

## CSP de `ner.html`

Par rapport à `index.html` : `connect-src 'self'`, `'wasm-unsafe-eval'` et
`blob:` dans `script-src`, `worker-src 'self' blob:`. Aucune origine extérieure.

Une balise `<meta>` CSP ne s'applique pas au Web Worker, qui suit les en-têtes
HTTP de son propre script. `vercel.json` envoie donc la même CSP en en-tête
HTTP pour `ner.html` et pour le script du worker (`/assets/ner-worker-*.js`,
nom fixé dans `vite.config.ts`). Le worker ne peut ainsi contacter que le site
lui-même, même si le code de transformers.js tentait d'appeler Hugging Face ou
un CDN.

## CSP de `installer-modele.html`

`connect-src 'self' https://huggingface.co https://*.hf.co`, `script-src
'self'` (pas de WebAssembly), `worker-src 'none'`, `form-action 'none'`.
La même règle est envoyée en en-tête HTTP par `vercel.json`, avec
`Referrer-Policy: no-referrer`. Hugging Face redirige le gros fichier vers un
serveur de distribution (vus : `us.aws.cdn.hf.co`, `us.gcp.cdn.hf.co`) :
d'où `*.hf.co`.
