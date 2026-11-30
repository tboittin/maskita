/**
 * Devine la langue d'un document (français ou anglais) pour choisir le modèle
 * de la détection avancée. C'est la langue du texte qui compte, pas celle de
 * l'interface.
 *
 * Méthode simple et sans dépendance : on compte les petits mots les plus
 * fréquents de chaque langue (articles, prépositions, pronoms). Ils forment
 * une bonne part de tout texte suivi et ne dépendent pas du sujet. Les mots
 * communs aux deux langues (« a », « on », « as »…) sont écartés.
 * L'utilisateur peut toujours corriger le choix.
 */
import type { LangueModele } from './modele';

const MOTS_FR = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'et', 'est', 'en', 'au', 'aux', 'dans', 'pour',
  'par', 'sur', 'avec', 'que', 'qui', 'pas', 'ne', 'il', 'elle', 'ils', 'elles', 'son', 'sa', 'ses',
  'ce', 'cette', 'ces', 'sont', 'été', 'nous', 'vous', 'leur', 'leurs', 'mais', 'ou', 'où', 'très',
]);

const MOTS_EN = new Set([
  'the', 'an', 'of', 'and', 'is', 'in', 'to', 'for', 'with', 'at', 'by', 'that', 'which',
  'who', 'not', 'he', 'she', 'they', 'his', 'her', 'their', 'this', 'these', 'are', 'was', 'were',
  'has', 'have', 'been', 'we', 'you', 'but', 'or', 'from', 'it', 'its', 'be', 'will', 'would',
]);

export interface LangueDetectee {
  langue: LangueModele;
  /** Faux si le texte ne permet pas de trancher (trop court, ou mélange). */
  sure: boolean;
}

/**
 * Langue la plus probable du texte. Sans indice suffisant, renvoie
 * `parDefaut` (la langue de l'interface) avec `sure: false`.
 */
export function detecterLangue(texte: string, parDefaut: LangueModele = 'fr'): LangueDetectee {
  let fr = 0;
  let en = 0;
  for (const mot of texte.toLowerCase().match(/\p{L}+/gu) ?? []) {
    if (MOTS_FR.has(mot)) fr++;
    if (MOTS_EN.has(mot)) en++;
  }
  const total = fr + en;
  // Moins de 5 petits mots, ou aucune langue nettement devant : on ne tranche pas.
  if (total < 5 || Math.max(fr, en) < 2 * Math.min(fr, en)) return { langue: parDefaut, sure: false };
  return { langue: fr > en ? 'fr' : 'en', sure: true };
}
