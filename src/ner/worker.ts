/// <reference lib="webworker" />
/**
 * MSK-004 — Web Worker de la détection avancée.
 *
 * Charge CamemBERT-NER (Xenova/camembert-ner, quantifié) avec
 * @huggingface/transformers et analyse le texte morceau par morceau, sans
 * bloquer l'interface. Aucune requête ne sort du site :
 *  - le modèle est relu dans le stockage local du navigateur, où la page
 *    installer-modele.html l'a rangé (allowRemoteModels = false : le worker
 *    ne contacte jamais Hugging Face), et ses empreintes sont revérifiées ;
 *  - le moteur WebAssembly vient de /ort/ (jamais un CDN).
 */
import { pipeline, env, type TokenClassificationPipeline } from '@huggingface/transformers';
import { decouperTexte, regrouperEntites, type EntiteNer, type JetonNer } from './regroupement';
import type { MessageVersWorker, MessageDuWorker } from './messages';
import { cheminsLocaux } from './compatibilite';
import { DOSSIER_MODELES, MODELE, cacheVerifie, modeleInstalle, type Stockages } from './modele';
import { MODELE_ABSENT } from './messages';

const stockages = caches as unknown as Stockages;

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = DOSSIER_MODELES;
// Le modèle ne vient que du stockage local, empreintes vérifiées à la lecture.
env.useBrowserCache = false;
env.useCustomCache = true;
env.customCache = cacheVerifie(stockages);
// Moteur WebAssembly servi par le site : voir cheminsLocaux (compatibilite.ts).
if (env.backends.onnx?.wasm) {
  env.backends.onnx.wasm.wasmPaths = cheminsLocaux(env.backends.onnx.wasm.wasmPaths);
}

let ner: Promise<TokenClassificationPipeline> | null = null;

function envoyer(message: MessageDuWorker) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message);
}

function charger(): Promise<TokenClassificationPipeline> {
  if (!ner) {
    const debut = performance.now();
    ner = modeleInstalle(stockages).then(installe => {
      if (!installe) throw new Error(MODELE_ABSENT);
      return pipeline('token-classification', MODELE, {
      dtype: 'q8',
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === 'progress' && p.file && p.total) {
          envoyer({ type: 'progression', fichier: p.file, charge: p.loaded ?? 0, total: p.total });
        }
      },
      }) as Promise<TokenClassificationPipeline>;
    }).then(
      (pipe) => {
        envoyer({ type: 'pret', dureeMs: Math.round(performance.now() - debut) });
        return pipe;
      },
      async (err: unknown) => {
        ner = null;
        // Un fichier abîmé a été supprimé à la lecture : le modèle est à réinstaller.
        if (!(await modeleInstalle(stockages).catch(() => true))) throw new Error(MODELE_ABSENT);
        throw err;
      },
    );
  }
  return ner;
}

async function analyser(id: number, texte: string) {
  const pipe = await charger();
  const debut = performance.now();
  const morceaux = decouperTexte(texte);
  const entites: EntiteNer[] = [];
  for (const morceau of morceaux) {
    const jetons = (await pipe(morceau.texte, { ignore_labels: [] })) as unknown as JetonNer[];
    entites.push(...regrouperEntites(morceau, jetons));
  }
  envoyer({
    type: 'resultat',
    id,
    entites,
    morceaux: morceaux.length,
    dureeMs: Math.round(performance.now() - debut),
  });
}

self.addEventListener('message', (e: MessageEvent<MessageVersWorker>) => {
  const msg = e.data;
  const echec = (err: unknown) =>
    envoyer({ type: 'erreur', id: msg.type === 'analyser' ? msg.id : undefined, message: String(err instanceof Error ? err.message : err) });
  if (msg.type === 'charger') charger().catch(echec);
  else if (msg.type === 'analyser') analyser(msg.id, msg.texte).catch(echec);
});
