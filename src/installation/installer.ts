/**
 * Installation d'un modèle de la détection avancée (page installer-modele.html).
 *
 * Télécharge chaque fichier depuis Hugging Face (version figée), vérifie sa
 * taille et son empreinte SHA-256, et ne le range dans le stockage local
 * qu'après vérification. Un fichier différent de celui attendu n'est jamais
 * enregistré.
 */
import {
  NOM_STOCKAGE,
  cleStockage,
  estConforme,
  lireVerifie,
  tailleTotale,
  type DescriptionModele,
  type FichierModele,
  type Stockages,
} from '../ner/modele';

/**
 * Adresse du fichier chez Hugging Face, pour la version figée. Définie ici et
 * non dans ner/modele.ts : seule la page d'installation connaît cette adresse.
 */
export function adresseHuggingFace(modele: DescriptionModele, fichier: FichierModele): string {
  return `https://huggingface.co/${modele.id}/resolve/${modele.revision}/${fichier.chemin}`;
}

export type ErreurInstallation = 'reseau' | 'empreinte' | 'stockage';

export class EchecInstallation extends Error {
  constructor(public readonly raison: ErreurInstallation, public readonly fichier: string, detail?: string) {
    super(`${raison} : ${fichier}${detail ? ` (${detail})` : ''}`);
    this.name = 'EchecInstallation';
  }
}

export interface OptionsInstallation {
  modele: DescriptionModele;
  stockages: Stockages;
  telecharger?: typeof fetch;
  /** Appelée avec le nombre d'octets reçus et le total attendu. */
  surProgression?: (recus: number, total: number) => void;
}

/** Télécharge un fichier en entier, sans jamais dépasser la taille attendue. */
async function telechargerFichier(
  modele: DescriptionModele,
  fichier: FichierModele,
  telecharger: typeof fetch,
  surOctets: (n: number) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  let reponse: Response;
  try {
    reponse = await telecharger(adresseHuggingFace(modele, fichier), {
      // Ni cookie ni adresse de provenance : Hugging Face ne reçoit que la demande du fichier.
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
  } catch (e) {
    throw new EchecInstallation('reseau', fichier.chemin, e instanceof Error ? e.message : String(e));
  }
  if (!reponse.ok || !reponse.body) {
    throw new EchecInstallation('reseau', fichier.chemin, `HTTP ${reponse.status}`);
  }
  const octets = new Uint8Array(new ArrayBuffer(fichier.taille));
  let recus = 0;
  const lecteur = reponse.body.getReader();
  try {
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      if (recus + value.byteLength > fichier.taille) {
        await lecteur.cancel();
        throw new EchecInstallation('empreinte', fichier.chemin, 'fichier plus gros que prévu');
      }
      octets.set(value, recus);
      recus += value.byteLength;
      surOctets(value.byteLength);
    }
  } catch (e) {
    if (e instanceof EchecInstallation) throw e;
    throw new EchecInstallation('reseau', fichier.chemin, e instanceof Error ? e.message : String(e));
  }
  if (recus !== fichier.taille) {
    throw new EchecInstallation('empreinte', fichier.chemin, 'fichier plus petit que prévu');
  }
  return octets;
}

/**
 * Installe le modèle. Les fichiers déjà rangés et conformes ne sont pas
 * retéléchargés. Lève `EchecInstallation` au premier problème.
 */
export async function installerModele({ modele, stockages, telecharger = fetch, surProgression }: OptionsInstallation): Promise<void> {
  let stockage;
  try {
    stockage = await stockages.open(NOM_STOCKAGE);
  } catch (e) {
    throw new EchecInstallation('stockage', NOM_STOCKAGE, e instanceof Error ? e.message : String(e));
  }
  let recus = 0;
  const avancer = (n: number) => {
    recus += n;
    surProgression?.(recus, total);
  };
  const total = tailleTotale(modele);
  for (const fichier of modele.fichiers) {
    if (await lireVerifie(stockage, modele, fichier)) {
      avancer(fichier.taille);
      continue;
    }
    const octets = await telechargerFichier(modele, fichier, telecharger, avancer);
    if (!(await estConforme(fichier, octets))) {
      throw new EchecInstallation('empreinte', fichier.chemin);
    }
    try {
      await stockage.put(
        cleStockage(modele, fichier),
        new Response(octets.buffer, {
          headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(fichier.taille) },
        }),
      );
    } catch (e) {
      throw new EchecInstallation('stockage', fichier.chemin, e instanceof Error ? e.message : String(e));
    }
  }
}

/** Supprime un modèle du stockage local. */
export async function desinstallerModele(stockages: Stockages, modele: DescriptionModele): Promise<void> {
  const stockage = await stockages.open(NOM_STOCKAGE);
  for (const fichier of modele.fichiers) await stockage.delete(cleStockage(modele, fichier));
}
