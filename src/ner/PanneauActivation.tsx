/**
 * MSK-004 — Panneau d'activation de la détection avancée (écran de dépôt).
 * Si le modèle n'est pas installé, renvoie vers installer-modele.html :
 * cette page-ci ne télécharge jamais rien hors du site.
 */
import { Bouton, Panneau } from '@khaleeno/maskita-design-system';
import { useLangue } from '../i18n/context';
import type { DetectionAvancee } from './useDetectionAvancee';

export function PanneauActivation({ detection }: { detection: DetectionAvancee }) {
  const { t } = useLangue();
  const { etat, progression, erreur, activer, compatibilite } = detection;
  return (
    <Panneau title={t('ner.titre')}>
      <div style={{ padding: 'var(--espacement-md)', display: 'flex', flexDirection: 'column', gap: 'var(--espacement-sm)' }}>
        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--couleur-texte-secondaire)' }}>
          {t('ner.description')}
        </p>
        {etat === 'incompatible' && compatibilite.raison && (
          <p role="alert" style={{ margin: 0, fontSize: '0.875rem' }}>
            {t('ner.incompatible')} {t(`ner.incompatible.${compatibilite.raison}`)}
          </p>
        )}
        {compatibilite.ok && compatibilite.memoireFaible && etat === 'inactif' && (
          <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--couleur-texte-secondaire)' }}>{t('ner.memoireFaible')}</p>
        )}
        {etat === 'absent' && (
          <p style={{ margin: 0, fontSize: '0.875rem' }}>
            {t('ner.absent')}{' '}
            <a href="/installer-modele.html" style={{ color: 'var(--couleur-primaire)' }}>{t('ner.lien.installer')}</a>
          </p>
        )}
        {(etat === 'inactif' || etat === 'erreur') && (
          <div>
            <Bouton variante="secondaire" onClick={activer}>{t('ner.bouton.activer')}</Bouton>
          </div>
        )}
        {etat === 'chargement' && (
          <div role="status">
            <progress value={progression} max={100} style={{ width: '100%' }} />
            <span style={{ fontSize: '0.875rem' }}>{t('ner.chargement', progression)}</span>
          </div>
        )}
        {etat === 'pret' && <p role="status" style={{ margin: 0, fontSize: '0.875rem' }}>✓ {t('ner.pret')}</p>}
        {etat === 'erreur' && erreur && <p role="alert" style={{ margin: 0, fontSize: '0.875rem' }}>{t('ner.erreur', erreur)}</p>}
      </div>
    </Panneau>
  );
}
