import { describe, it, expect } from 'vitest';
import {
  MODELES, MODELE_EN, MODELE_FR, NOM_STOCKAGE,
  cacheVerifie, cleStockage, estConforme, fichierPourCle,
  lireVerifie, modeleInstalle, sha256Hex, tailleMo, tailleTotale, type FichierModele,
} from './modele';
import { fauxStockages } from '../test/fauxStockage';

const octetsDe = (texte: string) => new TextEncoder().encode(texte);
/** Fichier fictif dont l'empreinte correspond à « abc ». */
const ABC: FichierModele = {
  chemin: 'abc.json',
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  taille: 3,
};

describe('description des modèles', () => {
  it.each(Object.values(MODELES))('$id : version figée, cinq fichiers avec empreinte et taille', modele => {
    expect(modele.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(modele.fichiers).toHaveLength(5);
    for (const f of modele.fichiers) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.taille).toBeGreaterThan(0);
    }
  });

  it('un modèle par langue, avec sa taille totale', () => {
    expect(MODELES.fr.id).toBe('Xenova/camembert-ner');
    expect(MODELES.en.id).toBe('onnx-community/deid_bert_i2b2-ONNX');
    expect(tailleTotale(MODELE_FR)).toBe(113706920);
    expect(tailleTotale(MODELE_EN)).toBe(109181184);
    expect(tailleMo(MODELE_FR)).toBe(114);
    expect(tailleMo(MODELE_EN)).toBe(109);
  });

  it('le modèle anglais ramène patients et soignants aux personnes, hôpitaux et organisations aux établissements', () => {
    expect(MODELE_FR.etiquettes).toBeUndefined();
    expect(MODELE_EN.etiquettes).toEqual({ PATIENT: 'PER', STAFF: 'PER', LOC: 'LOC', HOSP: 'ORG', PATORG: 'ORG' });
  });

  it('range chaque fichier sous le chemin que demande transformers.js', () => {
    expect(cleStockage(MODELE_FR, MODELE_FR.fichiers[0])).toBe('/modeles/Xenova/camembert-ner/config.json');
    expect(cleStockage(MODELE_EN, MODELE_EN.fichiers[4])).toBe('/modeles/onnx-community/deid_bert_i2b2-ONNX/onnx/model_quantized.onnx');
  });
});

describe('sha256Hex / estConforme', () => {
  it('calcule l’empreinte connue de « abc »', async () => {
    expect(await sha256Hex(octetsDe('abc'))).toBe(ABC.sha256);
  });

  it('accepte le fichier exact, refuse une autre taille ou un autre contenu', async () => {
    expect(await estConforme(ABC, octetsDe('abc'))).toBe(true);
    expect(await estConforme(ABC, octetsDe('abcd'))).toBe(false);
    expect(await estConforme(ABC, octetsDe('abd'))).toBe(false);
  });
});

describe('fichierPourCle', () => {
  it('reconnaît un fichier d’un des modèles par chemin ou par adresse complète', () => {
    expect(fichierPourCle('/modeles/Xenova/camembert-ner/tokenizer.json')?.fichier.chemin).toBe('tokenizer.json');
    expect(fichierPourCle('http://localhost:5173/modeles/Xenova/camembert-ner/config.json')?.fichier.chemin).toBe('config.json');
    const anglais = fichierPourCle('/modeles/onnx-community/deid_bert_i2b2-ONNX/config.json');
    expect(anglais?.modele).toBe(MODELE_EN);
    expect(anglais?.fichier).toBe(MODELE_EN.fichiers[0]);
  });

  it('ignore tout autre nom', () => {
    expect(fichierPourCle('/ort/ort-wasm-simd-threaded.wasm')).toBeUndefined();
    expect(fichierPourCle('/modeles/Autre/modele/config.json')).toBeUndefined();
    expect(fichierPourCle('https://huggingface.co/Xenova/camembert-ner/resolve/main/config.json')).toBeUndefined();
  });
});

describe('modeleInstalle', () => {
  it('est faux tant qu’il manque un fichier, vrai quand tous sont rangés', async () => {
    const { stockages, contenu, ouverts } = fauxStockages();
    expect(await modeleInstalle(stockages, MODELE_FR)).toBe(false);
    for (const f of MODELE_FR.fichiers.slice(0, 4)) contenu.set(cleStockage(MODELE_FR, f), octetsDe('x'));
    expect(await modeleInstalle(stockages, MODELE_FR)).toBe(false);
    contenu.set(cleStockage(MODELE_FR, MODELE_FR.fichiers[4]), octetsDe('x'));
    expect(await modeleInstalle(stockages, MODELE_FR)).toBe(true);
    expect(ouverts.every(nom => nom === NOM_STOCKAGE)).toBe(true);
  });

  it('distingue les modèles : le français installé ne rend pas l’anglais installé', async () => {
    const { stockages, contenu } = fauxStockages();
    for (const f of MODELE_FR.fichiers) contenu.set(cleStockage(MODELE_FR, f), octetsDe('x'));
    expect(await modeleInstalle(stockages, MODELE_FR)).toBe(true);
    expect(await modeleInstalle(stockages, MODELE_EN)).toBe(false);
  });
});

describe('lireVerifie', () => {
  it('rend les octets d’un fichier conforme', async () => {
    const { stockage, contenu } = fauxStockages();
    contenu.set(cleStockage(MODELE_FR, ABC), octetsDe('abc'));
    const octets = await lireVerifie(stockage, MODELE_FR, ABC);
    expect(new TextDecoder().decode(octets)).toBe('abc');
  });

  it('ne rend rien si le fichier est absent', async () => {
    expect(await lireVerifie(fauxStockages().stockage, MODELE_FR, ABC)).toBeUndefined();
  });

  it('supprime un fichier abîmé et ne rend rien', async () => {
    const { stockage, contenu } = fauxStockages();
    contenu.set(cleStockage(MODELE_FR, ABC), octetsDe('abd'));
    expect(await lireVerifie(stockage, MODELE_FR, ABC)).toBeUndefined();
    expect(contenu.has(cleStockage(MODELE_FR, ABC))).toBe(false);
  });
});

describe('cacheVerifie (cache donné à transformers.js)', () => {
  it('ne sert rien pour un nom inconnu ni pour un fichier absent', async () => {
    const cache = cacheVerifie(fauxStockages().stockages);
    expect(await cache.match('/ort/moteur.wasm')).toBeUndefined();
    expect(await cache.match(cleStockage(MODELE_FR, MODELE_FR.fichiers[0]))).toBeUndefined();
  });

  it('refuse et supprime un fichier du modèle dont l’empreinte ne correspond pas', async () => {
    const { stockages, contenu } = fauxStockages();
    const cle = cleStockage(MODELE_FR, MODELE_FR.fichiers[0]);
    contenu.set(cle, new Uint8Array(MODELE_FR.fichiers[0].taille));
    expect(await cacheVerifie(stockages).match(cle)).toBeUndefined();
    expect(contenu.has(cle)).toBe(false);
  });

  it('n’enregistre jamais rien', async () => {
    const { stockages, contenu } = fauxStockages();
    await cacheVerifie(stockages).put();
    expect(contenu.size).toBe(0);
  });
});
