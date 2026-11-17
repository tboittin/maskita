import { describe, it, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';

/** Petit modèle fictif : mêmes règles, fichiers de quelques octets. */
const { CONTENUS, FICHIERS_FICTIFS } = vi.hoisted(() => {
  const CONTENUS: Record<string, string> = { 'config.json': '{"a":1}', 'onnx/modele.onnx': 'poids du modèle' };
  return { CONTENUS, FICHIERS_FICTIFS: [] as { chemin: string; sha256: string; taille: number }[] };
});
for (const [chemin, texte] of Object.entries(CONTENUS)) {
  const octets = Buffer.from(texte);
  FICHIERS_FICTIFS.push({ chemin, sha256: createHash('sha256').update(octets).digest('hex'), taille: octets.byteLength });
}
vi.mock('../ner/modele', async importerOriginal => {
  const original = await importerOriginal<typeof import('../ner/modele')>();
  return {
    ...original,
    FICHIERS: FICHIERS_FICTIFS,
    get TAILLE_TOTALE() { return FICHIERS_FICTIFS.reduce((s, f) => s + f.taille, 0); },
  };
});

import { EchecInstallation, adresseHuggingFace, desinstallerModele, installerModele } from './installer';
import { MODELE, NOM_STOCKAGE, REVISION } from '../ner/modele';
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
    const adresse = adresseHuggingFace({ chemin: 'onnx/model_quantized.onnx', sha256: '', taille: 1 });
    expect(adresse).toBe(`https://huggingface.co/${MODELE}/resolve/${REVISION}/onnx/model_quantized.onnx`);
    expect(adresse).not.toContain('/main/');
  });

});

describe('installerModele', () => {
  it('télécharge, vérifie et range chaque fichier, en suivant la progression', async () => {
    const { stockages, contenu, ouverts } = fauxStockages();
    const { telecharger, appels } = fauxTelechargement();
    const progression: number[] = [];
    await installerModele({ stockages, telecharger, surProgression: (recus, total) => progression.push(recus / total) });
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
    await installerModele({ stockages: fauxStockages().stockages, telecharger });
    for (const { options } of appels) {
      expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' });
      expect(options?.method).toBeUndefined();
      expect(options?.body).toBeUndefined();
    }
  });

  it('ne retélécharge pas un fichier déjà rangé et conforme', async () => {
    const { stockages } = fauxStockages();
    await installerModele({ stockages, telecharger: fauxTelechargement().telecharger });
    const second = fauxTelechargement();
    const progression: number[] = [];
    await installerModele({ stockages, telecharger: second.telecharger, surProgression: (r, t) => progression.push(r / t) });
    expect(second.appels).toEqual([]);
    expect(progression.at(-1)).toBe(1);
  });

  it('remplace un fichier abîmé du stockage', async () => {
    const { stockages, contenu } = fauxStockages();
    contenu.set('/modeles/Xenova/camembert-ner/config.json', new TextEncoder().encode('{"a":2}'));
    const { telecharger, appels } = fauxTelechargement();
    await installerModele({ stockages, telecharger });
    expect(appels).toHaveLength(2);
    expect(Buffer.from(contenu.get('/modeles/Xenova/camembert-ner/config.json')!).toString()).toBe('{"a":1}');
  });

  it('refuse un fichier de même taille au contenu modifié, sans rien ranger', async () => {
    const { stockages, contenu } = fauxStockages();
    const { telecharger } = fauxTelechargement({ 'config.json': new Response('{"a":9}') });
    const e = await echec(installerModele({ stockages, telecharger }));
    expect(e).toBeInstanceOf(EchecInstallation);
    expect(e.raison).toBe('empreinte');
    expect(e.fichier).toBe('config.json');
    expect(contenu.size).toBe(0);
  });

  it('refuse un fichier plus gros ou plus petit que prévu', async () => {
    for (const corps of ['{"a":1}  et une suite', '{"a"']) {
      const { stockages, contenu } = fauxStockages();
      const { telecharger } = fauxTelechargement({ 'config.json': new Response(corps) });
      expect((await echec(installerModele({ stockages, telecharger }))).raison).toBe('empreinte');
      expect(contenu.size).toBe(0);
    }
  });

  it('signale une panne réseau ou une réponse d’erreur', async () => {
    for (const remplacement of [new Error('coupé'), new Response('', { status: 503 })]) {
      const { stockages, contenu } = fauxStockages();
      const { telecharger } = fauxTelechargement({ 'onnx/modele.onnx': remplacement });
      const e = await echec(installerModele({ stockages, telecharger }));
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
    expect((await echec(installerModele({ stockages: fauxStockages().stockages, telecharger }))).raison).toBe('reseau');
  });

  it('signale un stockage inaccessible ou plein', async () => {
    const { telecharger } = fauxTelechargement();
    const ferme = { open: async () => { throw new Error('interdit'); } };
    expect((await echec(installerModele({ stockages: ferme, telecharger }))).raison).toBe('stockage');
    const { stockages, stockage } = fauxStockages();
    stockage.put = async () => { throw new Error('QuotaExceededError'); };
    expect((await echec(installerModele({ stockages, telecharger }))).raison).toBe('stockage');
  });
});

describe('desinstallerModele', () => {
  it('retire tous les fichiers du stockage', async () => {
    const { stockages, contenu } = fauxStockages();
    await installerModele({ stockages, telecharger: fauxTelechargement().telecharger });
    expect(contenu.size).toBe(2);
    await desinstallerModele(stockages);
    expect(contenu.size).toBe(0);
  });
});
