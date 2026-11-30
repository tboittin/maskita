/**
 * Modèle de la détection avancée : quelle version, quelles empreintes, et où
 * il est rangé dans le navigateur.
 *
 * Le modèle n'est plus servi par le site. La page installer-modele.html le
 * télécharge une fois depuis Hugging Face, vérifie l'empreinte SHA-256 de
 * chaque fichier et le range dans le stockage local du navigateur (Cache API).
 * La page ner.html le relit depuis ce stockage, sans aucune requête externe,
 * et revérifie les empreintes à chaque chargement.
 */

export const MODELE = 'Xenova/camembert-ner';

/**
 * Version figée du dépôt Hugging Face (commit) : un changement côté
 * Hugging Face ne modifie pas silencieusement ce que Maskita charge.
 */
export const REVISION = '8e1988247e872ba0137062653b1e5033a31e14fc';

export interface FichierModele {
  /** Chemin dans le dépôt du modèle. */
  chemin: string;
  /** Empreinte SHA-256 attendue, en hexadécimal. */
  sha256: string;
  /** Taille attendue, en octets. */
  taille: number;
}

/** Pour changer de version : mettre à jour REVISION, les empreintes et les tailles. */
export const FICHIERS: readonly FichierModele[] = [
  { chemin: 'config.json', sha256: '3f928a29f1ee4578745e0a989f2d35666df49c7b431c8a3e01f52be661279699', taille: 941 },
  { chemin: 'tokenizer.json', sha256: '2fe563b59de779621fa6ef3756e7ae565a87d78ac249afb728daf743ba3821ed', taille: 2421091 },
  { chemin: 'tokenizer_config.json', sha256: 'ec016bffadf7b3ffc0ca3b9318d166b520a364c8ea3e40b0e26245738b1c08b5', taille: 516 },
  { chemin: 'special_tokens_map.json', sha256: '5bf5488fdfc958edafccea2aebff4c8b15e383c16bf2061e2cc955688502af8b', taille: 241 },
  { chemin: 'onnx/model_quantized.onnx', sha256: '43507a27e7e5500b5e197c8c7de803bc94bcc29ce156fcbb19bda18ed322960d', taille: 111284131 },
];

export const TAILLE_TOTALE = FICHIERS.reduce((somme, f) => somme + f.taille, 0);

/** Nom du stockage local. Le suffixe change si le format de rangement change. */
export const NOM_STOCKAGE = 'maskita-modele-ner-v1';

/** Dossier (fictif : rien n'y est servi) sous lequel transformers.js cherche le modèle. */
export const DOSSIER_MODELES = '/modeles/';

/** Clé d'un fichier dans le stockage local : le chemin que demande transformers.js. */
export function cleStockage(fichier: FichierModele): string {
  return `${DOSSIER_MODELES}${MODELE}/${fichier.chemin}`;
}

/** Ce dont on a besoin de la Cache API (remplaçable dans les tests). */
export interface Stockage {
  match: (cle: string) => Promise<Response | undefined>;
  put: (cle: string, reponse: Response) => Promise<void>;
  delete: (cle: string) => Promise<boolean>;
}

export interface Stockages {
  open: (nom: string) => Promise<Stockage>;
}

export async function sha256Hex(octets: BufferSource): Promise<string> {
  const empreinte = await crypto.subtle.digest('SHA-256', octets);
  return Array.from(new Uint8Array(empreinte), o => o.toString(16).padStart(2, '0')).join('');
}

/** Vrai si les octets sont exactement le fichier attendu (taille et empreinte). */
export async function estConforme(fichier: FichierModele, octets: ArrayBuffer | Uint8Array): Promise<boolean> {
  if (octets.byteLength !== fichier.taille) return false;
  return (await sha256Hex(octets as BufferSource)) === fichier.sha256;
}

/** Fichier attendu dont la clé termine le nom demandé (adresse absolue ou chemin). */
export function fichierPourCle(nom: string): FichierModele | undefined {
  let chemin = nom;
  try {
    chemin = new URL(nom, 'http://maskita.invalid').pathname;
  } catch {
    // nom inutilisable comme adresse : comparé tel quel
  }
  return FICHIERS.find(f => chemin === cleStockage(f));
}

/** Vrai si tous les fichiers du modèle sont rangés (présence seule, sans relire les empreintes). */
export async function modeleInstalle(stockages: Stockages): Promise<boolean> {
  const stockage = await stockages.open(NOM_STOCKAGE);
  for (const fichier of FICHIERS) {
    if (!(await stockage.match(cleStockage(fichier)))) return false;
  }
  return true;
}

/**
 * Lit un fichier du stockage local et vérifie son empreinte. Un fichier non
 * conforme est supprimé et la lecture renvoie `undefined` : le modèle devra
 * être réinstallé.
 */
export async function lireVerifie(stockage: Stockage, fichier: FichierModele): Promise<ArrayBuffer | undefined> {
  const cle = cleStockage(fichier);
  const reponse = await stockage.match(cle);
  if (!reponse) return undefined;
  const octets = await reponse.arrayBuffer();
  if (!(await estConforme(fichier, octets))) {
    await stockage.delete(cle);
    return undefined;
  }
  return octets;
}

/**
 * Cache donné à transformers.js (`env.customCache`) : il ne sert que les
 * fichiers du modèle, vérifiés, et n'enregistre jamais rien.
 */
export function cacheVerifie(stockages: Stockages) {
  return {
    async match(nom: string): Promise<Response | undefined> {
      const fichier = fichierPourCle(nom);
      if (!fichier) return undefined;
      const octets = await lireVerifie(await stockages.open(NOM_STOCKAGE), fichier);
      if (!octets) return undefined;
      return new Response(octets, { headers: { 'Content-Length': String(octets.byteLength) } });
    },
    async put(): Promise<void> {
      // Seule la page d'installation écrit dans le stockage.
    },
  };
}
