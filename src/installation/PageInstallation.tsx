/**
 * Page installer-modele.html : télécharge le modèle de la détection avancée
 * depuis Hugging Face et le range dans le navigateur.
 *
 * Cette page est la seule à pouvoir contacter Hugging Face. Elle ne reçoit
 * jamais de document : pas de zone de dépôt, pas de champ de fichier.
 */
import { useCallback, useEffect, useState } from 'react';
import { Bouton, Panneau } from '@khaleeno/maskita-design-system';
import { useLangue } from '../i18n/context';
import { modeleInstalle, type Stockages } from '../ner/modele';
import { EchecInstallation, desinstallerModele, installerModele, type OptionsInstallation } from './installer';

type Etat = 'verification' | 'absent' | 'telechargement' | 'installe' | 'erreur' | 'indisponible';

export interface PageInstallationProps {
  /** Stockage du navigateur (remplaçable dans les tests). Absent : installation impossible. */
  stockages?: Stockages;
  installer?: (options: OptionsInstallation) => Promise<void>;
}

const stockagesDuNavigateur = (): Stockages | undefined =>
  typeof caches === 'undefined' ? undefined : (caches as unknown as Stockages);

export function PageInstallation({ stockages = stockagesDuNavigateur(), installer = installerModele }: PageInstallationProps) {
  const { t } = useLangue();
  const [etat, setEtat] = useState<Etat>(stockages ? 'verification' : 'indisponible');
  const [progression, setProgression] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (!stockages) return;
    let actif = true;
    modeleInstalle(stockages).then(
      ok => { if (actif) setEtat(ok ? 'installe' : 'absent'); },
      () => { if (actif) setEtat('indisponible'); },
    );
    return () => { actif = false; };
  }, [stockages]);

  const lancer = useCallback(async () => {
    if (!stockages) return;
    setErreur(null);
    setProgression(0);
    setEtat('telechargement');
    try {
      await installer({
        stockages,
        surProgression: (recus, total) => setProgression(Math.min(100, Math.floor((recus / total) * 100))),
      });
      // Demande au navigateur de ne pas effacer le modèle de lui-même (sans effet s'il refuse).
      try { await navigator.storage?.persist?.(); } catch { /* facultatif */ }
      setEtat('installe');
    } catch (e) {
      const raison = e instanceof EchecInstallation ? e.raison : 'reseau';
      console.error('[Maskita installation]', e);
      setErreur(t(`installation.erreur.${raison}`));
      setEtat('erreur');
    }
  }, [stockages, installer, t]);

  const supprimer = useCallback(async () => {
    if (!stockages) return;
    await desinstallerModele(stockages);
    setEtat('absent');
  }, [stockages]);

  const paragraphe = { margin: 0, fontSize: '0.875rem' } as const;
  return (
    <main style={{ maxWidth: '40rem', margin: '0 auto', padding: 'var(--espacement-lg)' }}>
      <h1 style={{ fontSize: '1.25rem' }}>{t('installation.titre')}</h1>
      <Panneau title={t('installation.panneau')}>
        <div style={{ padding: 'var(--espacement-md)', display: 'flex', flexDirection: 'column', gap: 'var(--espacement-sm)' }}>
          <p style={paragraphe}>{t('installation.description')}</p>
          <p style={{ ...paragraphe, color: 'var(--couleur-texte-secondaire)' }}>{t('installation.confidentialite')}</p>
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
              <div style={{ display: 'flex', gap: 'var(--espacement-sm)', flexWrap: 'wrap', alignItems: 'center' }}>
                <a href="/ner.html" style={{ color: 'var(--couleur-primaire)' }}>{t('installation.lien.retour')}</a>
                <Bouton variante="secondaire" onClick={supprimer}>{t('installation.supprimer')}</Bouton>
              </div>
            </>
          )}
        </div>
      </Panneau>
      {etat !== 'installe' && (
        <p style={{ ...paragraphe, marginTop: 'var(--espacement-md)', textAlign: 'center' }}>
          <a href="/" style={{ color: 'var(--couleur-primaire)' }}>{t('ner.lien.retour')}</a>
        </p>
      )}
    </main>
  );
}
