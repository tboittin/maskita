/**
 * Page installer-modele.html : télécharge un modèle de la détection avancée
 * (un par langue de document) depuis Hugging Face et le range dans le
 * navigateur.
 *
 * Cette page est la seule à pouvoir contacter Hugging Face. Elle ne reçoit
 * jamais de document : pas de zone de dépôt, pas de champ de fichier.
 */
import { useCallback, useEffect, useState } from 'react';
import { Bouton, Panneau } from '@khaleeno/maskita-design-system';
import { useLangue } from '../i18n/context';
import { LANGUES_MODELE, MODELES, modeleInstalle, tailleMo, type LangueModele, type Stockages } from '../ner/modele';
import { EchecInstallation, desinstallerModele, installerModele, type OptionsInstallation } from './installer';

type Etat = 'verification' | 'absent' | 'telechargement' | 'installe' | 'erreur' | 'indisponible';

export interface PageInstallationProps {
  /** Stockage du navigateur (remplaçable dans les tests). Absent : installation impossible. */
  stockages?: Stockages;
  installer?: (options: OptionsInstallation) => Promise<void>;
}

const stockagesDuNavigateur = (): Stockages | undefined =>
  typeof caches === 'undefined' ? undefined : (caches as unknown as Stockages);

const paragraphe = { margin: 0, fontSize: '0.875rem' } as const;

/** Langue demandée par ner.html (?langue=en) : son modèle est montré en premier. */
function ordreDesLangues(): LangueModele[] {
  let demandee: string | null = null;
  try { demandee = new URLSearchParams(window.location.search).get('langue'); } catch { /* sans effet */ }
  const premiere = LANGUES_MODELE.find(l => l === demandee);
  return premiere ? [premiere, ...LANGUES_MODELE.filter(l => l !== premiere)] : [...LANGUES_MODELE];
}

/** Installation d'un modèle (une langue de document). */
function CarteModele({ langue, stockages, installer, surChangement }: {
  langue: LangueModele;
  stockages: Stockages;
  installer: (options: OptionsInstallation) => Promise<void>;
  surChangement: (langue: LangueModele, installe: boolean) => void;
}) {
  const { t } = useLangue();
  const modele = MODELES[langue];
  const [etat, setEtat] = useState<Etat>('verification');
  const [progression, setProgression] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    modeleInstalle(stockages, modele).then(
      ok => { if (actif) { setEtat(ok ? 'installe' : 'absent'); surChangement(langue, ok); } },
      () => { if (actif) setEtat('indisponible'); },
    );
    return () => { actif = false; };
  }, [stockages, modele, langue, surChangement]);

  const lancer = useCallback(async () => {
    setErreur(null);
    setProgression(0);
    setEtat('telechargement');
    try {
      await installer({
        modele,
        stockages,
        surProgression: (recus, total) => setProgression(Math.min(100, Math.floor((recus / total) * 100))),
      });
      // Demande au navigateur de ne pas effacer le modèle de lui-même (sans effet s'il refuse).
      try { await navigator.storage?.persist?.(); } catch { /* facultatif */ }
      setEtat('installe');
      surChangement(langue, true);
    } catch (e) {
      const raison = e instanceof EchecInstallation ? e.raison : 'reseau';
      console.error('[Maskita installation]', e);
      setErreur(t(`installation.erreur.${raison}`));
      setEtat('erreur');
    }
  }, [stockages, installer, modele, langue, surChangement, t]);

  const supprimer = useCallback(async () => {
    await desinstallerModele(stockages, modele);
    setEtat('absent');
    surChangement(langue, false);
  }, [stockages, modele, langue, surChangement]);

  return (
    <Panneau title={t('installation.panneau', t(`ner.langue.dans.${langue}`), modele.nom, tailleMo(modele))}>
      <div data-langue={langue} style={{ padding: 'var(--espacement-md)', display: 'flex', flexDirection: 'column', gap: 'var(--espacement-sm)' }}>
        {etat === 'indisponible' && <p role="alert" style={paragraphe}>{t('installation.indisponible')}</p>}
        {(etat === 'absent' || etat === 'erreur') && (
          <div><Bouton variante="primaire" onClick={lancer}>{t('installation.bouton')}</Bouton></div>
        )}
        {etat === 'telechargement' && (
          <div role="status">
            <progress value={progression} max={100} style={{ width: '100%' }} />
            <span style={paragraphe}>{t('installation.progression', progression)}</span>
          </div>
        )}
        {etat === 'erreur' && erreur && <p role="alert" style={paragraphe}>{erreur}</p>}
        {etat === 'installe' && (
          <>
            <p role="status" style={paragraphe}>✓ {t('installation.installe')}</p>
            <div><Bouton variante="secondaire" onClick={supprimer}>{t('installation.supprimer')}</Bouton></div>
          </>
        )}
      </div>
    </Panneau>
  );
}

export function PageInstallation({ stockages = stockagesDuNavigateur(), installer = installerModele }: PageInstallationProps) {
  const { t } = useLangue();
  const [langues] = useState(ordreDesLangues);
  const [installes, setInstalles] = useState<ReadonlySet<LangueModele>>(new Set());
  const surChangement = useCallback((langue: LangueModele, installe: boolean) => {
    setInstalles(avant => {
      const apres = new Set(avant);
      if (installe) apres.add(langue); else apres.delete(langue);
      return apres;
    });
  }, []);

  return (
    <main style={{ maxWidth: '40rem', margin: '0 auto', padding: 'var(--espacement-lg)', display: 'flex', flexDirection: 'column', gap: 'var(--espacement-md)' }}>
      <h1 style={{ fontSize: '1.25rem', margin: 0 }}>{t('installation.titre')}</h1>
      <p style={paragraphe}>{t('installation.description')}</p>
      <p style={{ ...paragraphe, color: 'var(--couleur-texte-secondaire)' }}>{t('installation.confidentialite')}</p>
      {!stockages ? (
        <p role="alert" style={paragraphe}>{t('installation.indisponible')}</p>
      ) : (
        <>
          <p style={paragraphe}>{t('installation.choix')}</p>
          {langues.map(langue => (
            <CarteModele key={langue} langue={langue} stockages={stockages} installer={installer} surChangement={surChangement} />
          ))}
        </>
      )}
      <p style={{ ...paragraphe, textAlign: 'center' }}>
        {installes.size > 0 ? (
          <a href="/ner.html" style={{ color: 'var(--couleur-primaire)' }}>{t('installation.lien.retour')}</a>
        ) : (
          <a href="/" style={{ color: 'var(--couleur-primaire)' }}>{t('ner.lien.retour')}</a>
        )}
      </p>
    </main>
  );
}
