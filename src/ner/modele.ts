/**
 * Modèles de la détection avancée (un par langue de document) : quelle
 * version, quelles empreintes, et où ils sont rangés dans le navigateur.
 *
 * Le modèle n'est plus servi par le site. La page installer-modele.html le
 * télécharge une fois depuis Hugging Face, vérifie l'empreinte SHA-256 de
 * chaque fichier et le range dans le stockage local du navigateur (Cache API).
 * La page ner.html le relit depuis ce stockage, sans aucune requête externe,
 * et revérifie les empreintes à chaque chargement.
 */

/** Langue d'un document, et donc du modèle qui l'analyse. */
export type LangueModele = 'fr' | 'en';

/** Langues proposées, dans l'ordre d'affichage. */
export const LANGUES_MODELE: readonly LangueModele[] = ['fr', 'en'];

export interface FichierModele {
  /** Chemin dans le dépôt du modèle. */
  chemin: string;
  /** Empreinte SHA-256 attendue, en hexadécimal. */
  sha256: string;
  /** Taille attendue, en octets. */
  taille: number;
}

/** Étiquettes que Maskita sait regrouper (voir regroupement.ts). */
export type EtiquetteMaskita = 'PER' | 'LOC' | 'ORG' | 'MISC';

export interface DescriptionModele {
  langue: LangueModele;
  /** Dépôt Hugging Face. */
  id: string;
  /** Nom montré à l'utilisateur. */
  nom: string;
  /**
   * Version figée du dépôt Hugging Face (commit) : un changement côté
   * Hugging Face ne modifie pas silencieusement ce que Maskita charge.
   */
  revision: string;
  /** Pour changer de version : mettre à jour la révision, les empreintes et les tailles. */
  fichiers: readonly FichierModele[];
  /**
   * Correspondance entre les étiquettes du modèle et celles de Maskita.
   * Absente : le modèle produit déjà PER, LOC, ORG et MISC. Une étiquette
   * absente de la correspondance est ignorée (dates, téléphones… : les
   * règles de Maskita s'en chargent déjà).
   */
  etiquettes?: Readonly<Record<string, EtiquetteMaskita>>;
}

/** Modèle français : CamemBERT-NER (presse et Wikipédia, PER/LOC/ORG/MISC). */
export const MODELE_FR: DescriptionModele = {
  langue: 'fr',
  id: 'Xenova/camembert-ner',
  nom: 'CamemBERT-NER',
  revision: '8e1988247e872ba0137062653b1e5033a31e14fc',
  fichiers: [
    { chemin: 'config.json', sha256: '3f928a29f1ee4578745e0a989f2d35666df49c7b431c8a3e01f52be661279699', taille: 941 },
    { chemin: 'tokenizer.json', sha256: '2fe563b59de779621fa6ef3756e7ae565a87d78ac249afb728daf743ba3821ed', taille: 2421091 },
    { chemin: 'tokenizer_config.json', sha256: 'ec016bffadf7b3ffc0ca3b9318d166b520a364c8ea3e40b0e26245738b1c08b5', taille: 516 },
    { chemin: 'special_tokens_map.json', sha256: '5bf5488fdfc958edafccea2aebff4c8b15e383c16bf2061e2cc955688502af8b', taille: 241 },
    { chemin: 'onnx/model_quantized.onnx', sha256: '43507a27e7e5500b5e197c8c7de803bc94bcc29ce156fcbb19bda18ed322960d', taille: 111284131 },
  ],
};

/**
 * Modèle anglais : obi/deid_bert_i2b2 converti en ONNX. Entraîné à
 * dé-identifier des notes cliniques (i2b2 2014), licence MIT. Étiquettes au
 * format BILOU (B-, I-, L-, U-) : patients et soignants deviennent des
 * personnes, hôpitaux et organisations des établissements.
 */
export const MODELE_EN: DescriptionModele = {
  langue: 'en',
  id: 'onnx-community/deid_bert_i2b2-ONNX',
  nom: 'deid-BERT i2b2',
  revision: '83055e30b17004448518fbb9b54fd4dc266136b6',
  fichiers: [
    { chemin: 'config.json', sha256: 'fac228c11a795dca03025527f660796f71e755c34c2974cdc912bd9117a68993', taille: 2441 },
    { chemin: 'tokenizer.json', sha256: 'cb26b43c98e8266ae3e99c2a583cf8315d73b33a17e6b20b4df7ff1f22392d34', taille: 669021 },
    { chemin: 'tokenizer_config.json', sha256: 'ad7746b4968fb60d6e2adb18b32f5699cb24d13a33c7d82abceb097fbbd70aa8', taille: 1410 },
    { chemin: 'special_tokens_map.json', sha256: '5d5b662e421ea9fac075174bb0688ee0d9431699900b90662acd44b2a350503a', taille: 695 },
    { chemin: 'onnx/model_quantized.onnx', sha256: '16f861980bfc21e13ad9b1270b1dd67c4235b56b397ef310ab40b8ed5aba5ce2', taille: 108507617 },
  ],
  etiquettes: { PATIENT: 'PER', STAFF: 'PER', LOC: 'LOC', HOSP: 'ORG', PATORG: 'ORG' },
};

export const MODELES: Readonly<Record<LangueModele, DescriptionModele>> = { fr: MODELE_FR, en: MODELE_EN };

export function tailleTotale(modele: DescriptionModele): number {
  return modele.fichiers.reduce((somme, f) => somme + f.taille, 0);
}

/** Taille arrondie en Mo, pour l'affichage. */
export function tailleMo(modele: DescriptionModele): number {
  return Math.round(tailleTotale(modele) / 1_000_000);
}

/** Nom du stockage local. Le suffixe change si le format de rangement change. */
export const NOM_STOCKAGE = 'maskita-modele-ner-v1';

/** Dossier (fictif : rien n'y est servi) sous lequel transformers.js cherche le modèle. */
export const DOSSIER_MODELES = '/modeles/';

/** Clé d'un fichier dans le stockage local : le chemin que demande transformers.js. */
export function cleStockage(modele: DescriptionModele, fichier: FichierModele): string {
  return `${DOSSIER_MODELES}${modele.id}/${fichier.chemin}`;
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

/** Fichier attendu (et son modèle) dont la clé est le nom demandé (adresse absolue ou chemin). */
export function fichierPourCle(nom: string): { modele: DescriptionModele; fichier: FichierModele } | undefined {
  let chemin = nom;
  try {
    chemin = new URL(nom, 'http://maskita.invalid').pathname;
  } catch {
    // nom inutilisable comme adresse : comparé tel quel
  }
  for (const modele of Object.values(MODELES)) {
    const fichier = modele.fichiers.find(f => chemin === cleStockage(modele, f));
    if (fichier) return { modele, fichier };
  }
  return undefined;
}

/** Vrai si tous les fichiers du modèle sont rangés (présence seule, sans relire les empreintes). */
export async function modeleInstalle(stockages: Stockages, modele: DescriptionModele): Promise<boolean> {
  const stockage = await stockages.open(NOM_STOCKAGE);
  for (const fichier of modele.fichiers) {
    if (!(await stockage.match(cleStockage(modele, fichier)))) return false;
  }
  return true;
}

/**
 * Lit un fichier du stockage local et vérifie son empreinte. Un fichier non
 * conforme est supprimé et la lecture renvoie `undefined` : le modèle devra
 * être réinstallé.
 */
export async function lireVerifie(
  stockage: Stockage,
  modele: DescriptionModele,
  fichier: FichierModele,
): Promise<ArrayBuffer | undefined> {
  const cle = cleStockage(modele, fichier);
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
      const trouve = fichierPourCle(nom);
      if (!trouve) return undefined;
      const octets = await lireVerifie(await stockages.open(NOM_STOCKAGE), trouve.modele, trouve.fichier);
      if (!octets) return undefined;
      return new Response(octets, { headers: { 'Content-Length': String(octets.byteLength) } });
    },
    async put(): Promise<void> {
      // Seule la page d'installation écrit dans le stockage.
    },
  };
}
