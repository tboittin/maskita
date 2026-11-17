import { describe, it, expect } from 'vitest';
import {
  FICHIERS, NOM_STOCKAGE, REVISION, TAILLE_TOTALE,
  cacheVerifie, cleStockage, estConforme, fichierPourCle,
  lireVerifie, modeleInstalle, sha256Hex, type FichierModele,
} from './modele';
import { fauxStockages } from '../test/fauxStockage';

const octetsDe = (texte: string) => new TextEncoder().encode(texte);
/** Fichier fictif dont l'empreinte correspond à « abc ». */
const ABC: FichierModele = {
  chemin: 'abc.json',
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  taille: 3,
};

describe('description du modèle', () => {
  it('fige la version et décrit cinq fichiers avec empreinte et taille', () => {
    expect(REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect(FICHIERS).toHaveLength(5);
    for (const f of FICHIERS) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.taille).toBeGreaterThan(0);
    }
    expect(TAILLE_TOTALE).toBe(113706920);
  });

  it('range chaque fichier sous le chemin que demande transformers.js', () => {
    expect(cleStockage(FICHIERS[0])).toBe('/modeles/Xenova/camembert-ner/config.json');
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
  it('reconnaît un fichier du modèle par chemin ou par adresse complète', () => {
    expect(fichierPourCle('/modeles/Xenova/camembert-ner/tokenizer.json')?.chemin).toBe('tokenizer.json');
    expect(fichierPourCle('http://localhost:5173/modeles/Xenova/camembert-ner/config.json')?.chemin).toBe('config.json');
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
    expect(await modeleInstalle(stockages)).toBe(false);
    for (const f of FICHIERS.slice(0, 4)) contenu.set(cleStockage(f), octetsDe('x'));
    expect(await modeleInstalle(stockages)).toBe(false);
    contenu.set(cleStockage(FICHIERS[4]), octetsDe('x'));
    expect(await modeleInstalle(stockages)).toBe(true);
    expect(ouverts.every(nom => nom === NOM_STOCKAGE)).toBe(true);
  });
});

describe('lireVerifie', () => {
  it('rend les octets d’un fichier conforme', async () => {
    const { stockage, contenu } = fauxStockages();
    contenu.set(cleStockage(ABC), octetsDe('abc'));
    const octets = await lireVerifie(stockage, ABC);
    expect(new TextDecoder().decode(octets)).toBe('abc');
  });

  it('ne rend rien si le fichier est absent', async () => {
    expect(await lireVerifie(fauxStockages().stockage, ABC)).toBeUndefined();
  });

  it('supprime un fichier abîmé et ne rend rien', async () => {
    const { stockage, contenu } = fauxStockages();
    contenu.set(cleStockage(ABC), octetsDe('abd'));
    expect(await lireVerifie(stockage, ABC)).toBeUndefined();
    expect(contenu.has(cleStockage(ABC))).toBe(false);
  });
});

describe('cacheVerifie (cache donné à transformers.js)', () => {
  it('ne sert rien pour un nom inconnu ni pour un fichier absent', async () => {
    const cache = cacheVerifie(fauxStockages().stockages);
    expect(await cache.match('/ort/moteur.wasm')).toBeUndefined();
    expect(await cache.match(cleStockage(FICHIERS[0]))).toBeUndefined();
  });

  it('refuse et supprime un fichier du modèle dont l’empreinte ne correspond pas', async () => {
    const { stockages, contenu } = fauxStockages();
    const cle = cleStockage(FICHIERS[0]);
    contenu.set(cle, new Uint8Array(FICHIERS[0].taille));
    expect(await cacheVerifie(stockages).match(cle)).toBeUndefined();
    expect(contenu.has(cle)).toBe(false);
  });

  it('n’enregistre jamais rien', async () => {
    const { stockages, contenu } = fauxStockages();
    await cacheVerifie(stockages).put();
    expect(contenu.size).toBe(0);
  });
});
