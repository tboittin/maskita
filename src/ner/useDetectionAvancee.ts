/**
 * MSK-004 — Hook de la détection avancée (page ner.html uniquement).
 *
 * Il y a un modèle par langue de document (français, anglais). Le hook :
 *  - regarde quels modèles sont installés dans le navigateur (sinon la page
 *    renvoie vers installer-modele.html) ;
 *  - garde la langue choisie : celle de l'interface au départ, puis celle
 *    détectée dans le document, ou celle que l'utilisateur a choisie ;
 *  - crée le Web Worker à l'activation (jamais avant : tant que l'utilisateur
 *    n'a pas cliqué, aucune requête), suit le chargement du modèle de la
 *    langue choisie et renvoie les entités trouvées sous forme de `Detection`.
 * Une fois la détection activée, changer de langue charge l'autre modèle.
 * Les durées sont écrites dans la console pour la mesure de MSK-005.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Detection } from '../utils/regex';
import { MODELE_ABSENT, type MessageDuWorker, type MessageVersWorker } from './messages';
import { LANGUES_MODELE, MODELES, modeleInstalle, type LangueModele, type Stockages } from './modele';
import { versDetections } from './regroupement';
import { verifierCompatibilite, type Compatibilite } from './compatibilite';

/**
 * `verification` : on regarde si le modèle est installé ; `absent` : celui de
 * la langue choisie ne l'est pas, la page propose de l'installer.
 */
export type EtatDetectionAvancee =
  | 'verification' | 'absent' | 'inactif' | 'incompatible' | 'chargement' | 'pret' | 'erreur';

/** D'où vient la langue choisie. */
export type OrigineLangue = 'interface' | 'document' | 'utilisateur';

export interface DetectionAvancee {
  etat: EtatDetectionAvancee;
  /** Langue du document, donc du modèle utilisé. */
  langue: LangueModele;
  origineLangue: OrigineLangue;
  /** Modèles installés dans ce navigateur (vide pendant la vérification). */
  installes: readonly LangueModele[];
  /** Avancement du chargement du modèle, de 0 à 100. */
  progression: number;
  erreur: string | null;
  /** Résultat de la vérification du navigateur, faite avant tout téléchargement. */
  compatibilite: Compatibilite;
  activer: () => void;
  /** Change la langue (détectée dans un nouveau document, ou choisie par l'utilisateur). */
  choisirLangue: (langue: LangueModele, origine: OrigineLangue) => void;
  analyser: (texte: string) => Promise<Detection[]>;
}

/** Fabrique du worker, remplaçable dans les tests. */
export type FabriqueWorker = () => Pick<Worker, 'postMessage' | 'terminate' | 'addEventListener'>;

const fabriqueParDefaut: FabriqueWorker = () =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });

/** Dit quels modèles sont rangés dans le navigateur (remplaçable dans les tests). */
export type VerifierInstallation = () => Promise<LangueModele[]>;

const installationParDefaut: VerifierInstallation = async () => {
  if (typeof caches === 'undefined') return [];
  const stockages = caches as unknown as Stockages;
  const installes: LangueModele[] = [];
  for (const langue of LANGUES_MODELE) {
    if (await modeleInstalle(stockages, MODELES[langue])) installes.push(langue);
  }
  return installes;
};

export function useDetectionAvancee(
  fabrique: FabriqueWorker = fabriqueParDefaut,
  verifier: () => Compatibilite = verifierCompatibilite,
  verifierInstallation: VerifierInstallation = installationParDefaut,
  /** Faux sur la page par défaut : le hook reste inerte et ne lit rien. */
  actif = true,
  /** Langue de départ : celle de l'interface. */
  langueInitiale: LangueModele = 'fr',
): DetectionAvancee {
  const [compatibilite] = useState(verifier);
  /** null tant que la vérification n'est pas finie. */
  const [installes, setInstalles] = useState<LangueModele[] | null>(null);
  const [langue, setLangue] = useState<LangueModele>(langueInitiale);
  const [origineLangue, setOrigineLangue] = useState<OrigineLangue>('interface');
  /** Vrai après le clic sur « Activer ». */
  const [active, setActive] = useState(false);
  /** Langue du modèle en cours de chargement, ou chargé (un seul à la fois). */
  const [enChargement, setEnChargement] = useState<LangueModele | null>(null);
  const [pret, setPret] = useState<LangueModele | null>(null);
  const [progression, setProgression] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  const worker = useRef<ReturnType<FabriqueWorker> | null>(null);
  const attentes = useRef(new Map<number, { resoudre: (d: Detection[]) => void; rejeter: (e: Error) => void }>());
  const prochainId = useRef(1);
  const fichiers = useRef(new Map<string, { charge: number; total: number }>());
  const langueCourante = useRef(langue);
  langueCourante.current = langue;

  useEffect(() => () => worker.current?.terminate(), []);

  useEffect(() => {
    if (!actif || !compatibilite.ok) return;
    let monte = true;
    verifierInstallation().then(
      liste => { if (monte) setInstalles(liste); },
      () => { if (monte) setInstalles([]); },
    );
    return () => { monte = false; };
  }, [actif, compatibilite.ok, verifierInstallation]);

  const surMessage = useCallback((e: MessageEvent<MessageDuWorker>) => {
    const msg = e.data;
    switch (msg.type) {
      case 'progression': {
        if (msg.langue !== langueCourante.current) break;
        fichiers.current.set(msg.fichier, { charge: msg.charge, total: msg.total });
        let charge = 0;
        let total = 0;
        fichiers.current.forEach(f => { charge += f.charge; total += f.total; });
        setProgression(total > 0 ? Math.min(100, Math.round((charge / total) * 100)) : 0);
        break;
      }
      case 'pret':
        console.info(`[Maskita NER] modèle ${MODELES[msg.langue].nom} chargé en ${msg.dureeMs} ms`);
        setPret(msg.langue);
        setEnChargement(actuel => (actuel === msg.langue ? null : actuel));
        if (msg.langue === langueCourante.current) setProgression(100);
        break;
      case 'resultat': {
        console.info(
          `[Maskita NER] analyse : ${msg.dureeMs} ms, ${msg.morceaux} morceaux, ${msg.entites.length} entités`,
        );
        console.table(msg.entites.map(en => ({ etiquette: en.etiquette, valeur: en.valeur, score: en.score.toFixed(2) })));
        const attente = attentes.current.get(msg.id);
        attentes.current.delete(msg.id);
        attente?.resoudre(versDetections(msg.entites));
        break;
      }
      case 'erreur': {
        console.error('[Maskita NER]', msg.message);
        if (msg.id !== undefined) {
          const attente = attentes.current.get(msg.id);
          attentes.current.delete(msg.id);
          attente?.rejeter(new Error(msg.message));
          break;
        }
        const langueErreur = msg.langue ?? langueCourante.current;
        setEnChargement(actuel => (actuel === langueErreur ? null : actuel));
        if (msg.message === MODELE_ABSENT) {
          setInstalles(liste => (liste ?? []).filter(l => l !== langueErreur));
        } else if (langueErreur === langueCourante.current) {
          setErreur(msg.message);
        }
        break;
      }
    }
  }, []);

  const obtenirWorker = useCallback(() => {
    if (!worker.current) {
      worker.current = fabrique();
      worker.current.addEventListener('message', surMessage as EventListener);
    }
    return worker.current;
  }, [fabrique, surMessage]);

  const estInstalle = useCallback((l: LangueModele) => installes !== null && installes.includes(l), [installes]);

  const charger = useCallback((l: LangueModele) => {
    setErreur(null);
    setProgression(0);
    fichiers.current.clear();
    setEnChargement(l);
    setPret(null);
    const message: MessageVersWorker = { type: 'charger', langue: l };
    obtenirWorker().postMessage(message);
  }, [obtenirWorker]);

  const activer = useCallback(() => {
    if (!compatibilite.ok || !estInstalle(langue)) return; // rien n'est chargé
    setActive(true);
    charger(langue);
  }, [compatibilite.ok, estInstalle, langue, charger]);

  const choisirLangue = useCallback((l: LangueModele, origine: OrigineLangue) => {
    setOrigineLangue(origine);
    if (l === langue) return;
    setLangue(l);
    setErreur(null);
    // Détection déjà activée : on charge tout de suite le modèle de cette langue.
    if (active && compatibilite.ok && estInstalle(l) && pret !== l && enChargement !== l) charger(l);
  }, [langue, active, compatibilite.ok, estInstalle, pret, enChargement, charger]);

  const analyser = useCallback((texte: string) => {
    const id = prochainId.current++;
    return new Promise<Detection[]>((resoudre, rejeter) => {
      attentes.current.set(id, { resoudre, rejeter });
      const message: MessageVersWorker = { type: 'analyser', id, texte, langue: langueCourante.current };
      obtenirWorker().postMessage(message);
    });
  }, [obtenirWorker]);

  let etat: EtatDetectionAvancee;
  if (!compatibilite.ok) etat = 'incompatible';
  else if (!actif) etat = 'inactif';
  else if (installes === null) etat = 'verification';
  else if (!estInstalle(langue)) etat = 'absent';
  else if (enChargement === langue) etat = 'chargement';
  else if (pret === langue) etat = 'pret';
  else if (erreur) etat = 'erreur';
  else etat = 'inactif';

  return {
    etat,
    langue,
    origineLangue,
    installes: installes ?? [],
    progression,
    erreur,
    compatibilite,
    activer,
    choisirLangue,
    analyser,
  };
}
