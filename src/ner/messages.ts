/** MSK-004 — Messages échangés entre la page et le Web Worker NER. */
import type { EntiteNer } from './regroupement';
import type { LangueModele } from './modele';

export type MessageVersWorker =
  | { type: 'charger'; langue: LangueModele }
  | { type: 'analyser'; id: number; texte: string; langue: LangueModele };

export type MessageDuWorker =
  | { type: 'progression'; langue: LangueModele; fichier: string; charge: number; total: number }
  | { type: 'pret'; langue: LangueModele; dureeMs: number }
  | { type: 'resultat'; id: number; entites: EntiteNer[]; morceaux: number; dureeMs: number }
  | { type: 'erreur'; id?: number; langue?: LangueModele; message: string };

/** Message d'erreur du worker quand le modèle n'est pas (ou plus) dans le stockage local. */
export const MODELE_ABSENT = 'modele-absent';
