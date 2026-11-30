import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { PanneauActivation } from './PanneauActivation';
import type { DetectionAvancee, EtatDetectionAvancee } from './useDetectionAvancee';
import { renderAvecI18n } from '../test/renderAvecI18n';

const detection = (etat: EtatDetectionAvancee, plus: Partial<DetectionAvancee> = {}): DetectionAvancee => ({
  etat, langue: 'fr', origineLangue: 'interface', installes: [], progression: 0, erreur: null,
  compatibilite: { ok: true, memoireFaible: false },
  activer: vi.fn(), choisirLangue: vi.fn(), analyser: vi.fn(), ...plus,
});

describe('PanneauActivation', () => {
  it('renvoie vers la page d’installation quand le modèle est absent', () => {
    renderAvecI18n(<PanneauActivation detection={detection('absent')} />);
    expect(screen.getByText(/Le modèle pour les documents en français n'est pas encore installé/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Installer le modèle \(114 Mo/ }).getAttribute('href')).toBe('/installer-modele.html?langue=fr');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('renvoie vers le modèle anglais pour un document en anglais', () => {
    renderAvecI18n(<PanneauActivation detection={detection('absent', { langue: 'en', origineLangue: 'document' })} />);
    expect(screen.getByText(/documents en anglais/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Installer le modèle \(109 Mo/ }).getAttribute('href')).toBe('/installer-modele.html?langue=en');
  });

  it('montre la langue du document, dit si elle a été détectée, et permet de la changer', () => {
    const d = detection('inactif', { langue: 'en', origineLangue: 'document' });
    renderAvecI18n(<PanneauActivation detection={d} />);
    const choix = screen.getByRole('combobox', { name: 'Langue du document' }) as HTMLSelectElement;
    expect(choix.value).toBe('en');
    expect(screen.getByText(/Détectée dans le document/)).toBeTruthy();
    fireEvent.change(choix, { target: { value: 'fr' } });
    expect(d.choisirLangue).toHaveBeenCalledWith('fr', 'utilisateur');
  });

  it('ne dit pas « détectée » quand la langue vient de l’interface', () => {
    renderAvecI18n(<PanneauActivation detection={detection('inactif')} />);
    expect(screen.queryByText(/Détectée dans le document/)).toBeNull();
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
