import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';

/** Petit modèle fictif : mêmes règles, fichiers de quelques octets. */
const CONTENUS: Record<string, string> = { 'config.json': '{"a":1}', 'onnx/modele.onnx': 'poids du modèle' };
const FICTIF: DescriptionModele = {
  langue: 'fr',
  id: 'Xenova/camembert-ner',
  nom: 'Fictif',
  revision: '0123456789abcdef0123456789abcdef01234567',
  fichiers: Object.entries(CONTENUS).map(([chemin, texte]) => {
    const octets = Buffer.from(texte);
    return { chemin, sha256: createHash('sha256').update(octets).digest('hex'), taille: octets.byteLength };
  }),
};
const REVISION = FICTIF.revision;

import { EchecInstallation, adresseHuggingFace, desinstallerModele, installerModele } from './installer';
import { MODELE_EN, NOM_STOCKAGE, type DescriptionModele } from '../ner/modele';
import { fauxStockages } from '../test/fauxStockage';

/** Faux Hugging Face : sert CONTENUS, sauf remplacement. */
function fauxTelechargement(remplacements: Record<string, Response | Error> = {}) {
  const appels: { adresse: string; options?: RequestInit }[] = [];
  const telecharger = (async (adresse: string, options?: RequestInit) => {
    appels.push({ adresse, options });
    const chemin = adresse.split(`/resolve/${REVISION}/`)[1];
    const remplacement = remplacements[chemin];
    if (remplacement instanceof Error) throw remplacement;
    return remplacement ?? new Response(CONTENUS[chemin]);
  }) as unknown as typeof fetch;
  return { telecharger, appels };
}

const echec = async (promesse: Promise<void>) => {
  try { await promesse; } catch (e) { return e as EchecInstallation; }
  throw new Error('aurait dû échouer');
};

describe('adresseHuggingFace', () => {
  it('construit l’adresse Hugging Face de la version figée, jamais « main »', () => {
    const adresse = adresseHuggingFace(FICTIF, { chemin: 'onnx/model_quantized.onnx', sha256: '', taille: 1 });
    expect(adresse).toBe(`https://huggingface.co/Xenova/camembert-ner/resolve/${REVISION}/onnx/model_quantized.onnx`);
    expect(adresse).not.toContain('/main/');
  });

  it('pointe vers le dépôt et la version de chaque modèle', () => {
    const fichier = MODELE_EN.fichiers[0];
    expect(adresseHuggingFace(MODELE_EN, fichier)).toBe(
      `https://huggingface.co/onnx-community/deid_bert_i2b2-ONNX/resolve/${MODELE_EN.revision}/config.json`);
  });

});

describe('installerModele', () => {
  it('télécharge, vérifie et range chaque fichier, en suivant la progression', async () => {
    const { stockages, contenu, ouverts } = fauxStockages();
    const { telecharger, appels } = fauxTelechargement();
    const progression: number[] = [];
    await installerModele({ modele: FICTIF, stockages, telecharger, surProgression: (recus, total) => progression.push(recus / total) });
    expect([...contenu.keys()]).toEqual([
      '/modeles/Xenova/camembert-ner/config.json',
      '/modeles/Xenova/camembert-ner/onnx/modele.onnx',
    ]);
    expect(Buffer.from(contenu.get('/modeles/Xenova/camembert-ner/config.json')!).toString()).toBe('{"a":1}');
    expect(ouverts).toContain(NOM_STOCKAGE);
    expect(progression.at(-1)).toBe(1);
    expect(appels.map(a => a.adresse)).toEqual([
      `https://huggingface.co/Xenova/camembert-ner/resolve/${REVISION}/config.json`,
      `https://huggingface.co/Xenova/camembert-ner/resolve/${REVISION}/onnx/modele.onnx`,
    ]);
  });

  it('n’envoie ni cookie ni adresse de provenance à Hugging Face', async () => {
    const { telecharger, appels } = fauxTelechargement();
    await installerModele({ modele: FICTIF, stockages: fauxStockages().stockages, telecharger });
    for (const { options } of appels) {
      expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
      expect(options?.method).toBeUndefined();
      expect(options?.body).toBeUndefined();
    }
  });

  it('ne retélécharge pas un fichier déjà rangé et conforme', async () => {
    const { stockages } = fauxStockages();
    await installerModele({ modele: FICTIF, stockages, telecharger: fauxTelechargement().telecharger });
    const second = fauxTelechargement();
    const progression: number[] = [];
    await installerModele({ modele: FICTIF, stockages, telecharger: second.telecharger, surProgression: (r, t) => progression.push(r / t) });
    expect(second.appels).toEqual([]);
    expect(progression.at(-1)).toBe(1);
  });

  it('remplace un fichier abîmé du stockage', async () => {
    const { stockages, contenu } = fauxStockages();
    contenu.set('/modeles/Xenova/camembert-ner/config.json', new TextEncoder().encode('{"a":2}'));
    const { telecharger, appels } = fauxTelechargement();
    await installerModele({ modele: FICTIF, stockages, telecharger });
    expect(appels).toHaveLength(2);
    expect(Buffer.from(contenu.get('/modeles/Xenova/camembert-ner/config.json')!).toString()).toBe('{"a":1}');
  });

  it('refuse un fichier de même taille au contenu modifié, sans rien ranger', async () => {
    const { stockages, contenu } = fauxStockages();
    const { telecharger } = fauxTelechargement({ 'config.json': new Response('{"a":9}') });
    const e = await echec(installerModele({ modele: FICTIF, stockages, telecharger }));
    expect(e).toBeInstanceOf(EchecInstallation);
    expect(e.raison).toBe('empreinte');
    expect(e.fichier).toBe('config.json');
    expect(contenu.size).toBe(0);
  });

  it('refuse un fichier plus gros ou plus petit que prévu', async () => {
    for (const corps of ['{"a":1}  et une suite', '{"a"']) {
      const { stockages, contenu } = fauxStockages();
      const { telecharger } = fauxTelechargement({ 'config.json': new Response(corps) });
      expect((await echec(installerModele({ modele: FICTIF, stockages, telecharger }))).raison).toBe('empreinte');
      expect(contenu.size).toBe(0);
    }
  });

  it('signale une panne réseau ou une réponse d’erreur', async () => {
    for (const remplacement of [new Error('coupé'), new Response('', { status: 503 })]) {
      const { stockages, contenu } = fauxStockages();
      const { telecharger } = fauxTelechargement({ 'onnx/modele.onnx': remplacement });
      const e = await echec(installerModele({ modele: FICTIF, stockages, telecharger }));
      expect(e.raison).toBe('reseau');
      expect(e.fichier).toBe('onnx/modele.onnx');
      // Le premier fichier, vérifié, reste rangé : il ne sera pas retéléchargé
      expect(contenu.size).toBe(1);
    }
  });

  it('signale une coupure en cours de téléchargement', async () => {
    const corps = new ReadableStream<Uint8Array>({
      start(c) { c.enqueue(new TextEncoder().encode('{"a')); c.error(new Error('coupure')); },
    });
    const { telecharger } = fauxTelechargement({ 'config.json': new Response(corps) });
    expect((await echec(installerModele({ modele: FICTIF, stockages: fauxStockages().stockages, telecharger }))).raison).toBe('reseau');
  });

  it('signale un stockage inaccessible ou plein', async () => {
    const { telecharger } = fauxTelechargement();
    const ferme = { open: async () => { throw new Error('interdit'); } };
    expect((await echec(installerModele({ modele: FICTIF, stockages: ferme, telecharger }))).raison).toBe('stockage');
    const { stockages, stockage } = fauxStockages();
    stockage.put = async () => { throw new Error('QuotaExceededError'); };
    expect((await echec(installerModele({ modele: FICTIF, stockages, telecharger }))).raison).toBe('stockage');
  });
});

describe('desinstallerModele', () => {
  it('retire tous les fichiers du modèle, et seulement eux', async () => {
    const { stockages, contenu } = fauxStockages();
    await installerModele({ modele: FICTIF, stockages, telecharger: fauxTelechargement().telecharger });
    expect(contenu.size).toBe(2);
    contenu.set('/modeles/autre/modele/config.json', new Uint8Array(1));
    await desinstallerModele(stockages, FICTIF);
    expect([...contenu.keys()]).toEqual(['/modeles/autre/modele/config.json']);
  });
});
