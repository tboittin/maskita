import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { PanneauActivation } from './PanneauActivation';
import type { DetectionAvancee, EtatDetectionAvancee } from './useDetectionAvancee';
import { renderAvecI18n } from '../test/renderAvecI18n';

const detection = (etat: EtatDetectionAvancee, plus: Partial<DetectionAvancee> = {}): DetectionAvancee => ({
  etat, progression: 0, erreur: null, compatibilite: { ok: true, memoireFaible: false },
  activer: vi.fn(), analyser: vi.fn(), ...plus,
});

describe('PanneauActivation', () => {
  it('renvoie vers la page d’installation quand le modèle est absent', () => {
    renderAvecI18n(<PanneauActivation detection={detection('absent')} />);
    expect(screen.getByText(/Le modèle n'est pas encore installé/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Installer le modèle/ }).getAttribute('href')).toBe('/installer-modele.html');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('n’affiche ni bouton ni lien pendant la vérification', () => {
    renderAvecI18n(<PanneauActivation detection={detection('verification')} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('propose d’activer quand le modèle est installé', () => {
    const d = detection('inactif');
    renderAvecI18n(<PanneauActivation detection={d} />);
    fireEvent.click(screen.getByRole('button', { name: 'Activer la détection avancée' }));
    expect(d.activer).toHaveBeenCalled();
  });

  it('affiche le chargement, l’état prêt et les erreurs', () => {
    const { unmount } = renderAvecI18n(<PanneauActivation detection={detection('chargement', { progression: 30 })} />);
    expect(screen.getByText('Chargement du modèle… 30 %')).toBeTruthy();
    unmount();
    const pret = renderAvecI18n(<PanneauActivation detection={detection('pret')} />);
    expect(screen.getByText(/Modèle prêt/)).toBeTruthy();
    pret.unmount();
    renderAvecI18n(<PanneauActivation detection={detection('erreur', { erreur: 'panne' })} />);
    expect(screen.getByRole('alert').textContent).toMatch(/panne/);
  });

  it('explique une incompatibilité et signale une mémoire faible', () => {
    const { unmount } = renderAvecI18n(
      <PanneauActivation detection={detection('incompatible', { compatibilite: { ok: false, raison: 'simd', memoireFaible: false } })} />);
    expect(screen.getByRole('alert').textContent).toMatch(/trop ancien/);
    unmount();
    renderAvecI18n(<PanneauActivation detection={detection('inactif', { compatibilite: { ok: true, memoireFaible: true } })} />);
    expect(screen.getByText(/peu de mémoire/)).toBeTruthy();
  });
});
