import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { PageInstallation } from './PageInstallation';
import { EchecInstallation, type OptionsInstallation } from './installer';
import { MODELE_EN, MODELE_FR, cleStockage, type DescriptionModele } from '../ner/modele';
import { fauxStockages } from '../test/fauxStockage';
import { renderAvecI18n } from '../test/renderAvecI18n';

const BOUTON = 'Télécharger et installer le modèle';

function stockagesRemplis(...modeles: DescriptionModele[]) {
  const faux = fauxStockages();
  for (const m of modeles) for (const f of m.fichiers) faux.contenu.set(cleStockage(m, f), new Uint8Array(1));
  return faux;
}

/** Panneau d'un modèle (une langue). */
const carte = (langue: 'fr' | 'en') => within(document.querySelector(`[data-langue="${langue}"]`) as HTMLElement);

describe('PageInstallation', () => {
  it('propose l’installation quand le modèle est absent, sans rien télécharger', async () => {
    const installer = vi.fn();
    const { container } = renderAvecI18n(<PageInstallation stockages={fauxStockages().stockages} installer={installer} />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: BOUTON })).toHaveLength(2));
    expect(screen.getByText('Documents en français : modèle CamemBERT-NER (114 Mo)')).toBeTruthy();
    expect(screen.getByText('Documents en anglais : modèle deid-BERT i2b2 (109 Mo)')).toBeTruthy();
    expect(installer).not.toHaveBeenCalled();
    // La page ne reçoit jamais de document
    expect(container.querySelector('input')).toBeNull();
    expect(screen.getByText(/Cette page ne reçoit aucun document/)).toBeTruthy();
  });

  it('suit la progression puis annonce le modèle installé, avec un lien vers la détection', async () => {
    let terminer!: () => void;
    const installer = vi.fn(async ({ surProgression }: OptionsInstallation) => {
      surProgression?.(42, 100);
      await new Promise<void>(r => { terminer = r; });
    });
    renderAvecI18n(<PageInstallation stockages={fauxStockages().stockages} installer={installer} />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: BOUTON })).toHaveLength(2));
    expect(screen.queryByRole('link', { name: /Aller à la détection avancée/ })).toBeNull();
    fireEvent.click(carte('en').getByRole('button', { name: BOUTON }));
    expect(installer.mock.calls[0][0].modele).toBe(MODELE_EN);
    expect(await carte('en').findByText('Téléchargement du modèle… 42 %')).toBeTruthy();
    expect(carte('en').queryByRole('button', { name: BOUTON })).toBeNull();
    // L'autre modèle reste à installer, indépendamment
    expect(carte('fr').getByRole('button', { name: BOUTON })).toBeTruthy();
    terminer();
    expect(await carte('en').findByText(/Modèle installé dans ce navigateur/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Aller à la détection avancée/ }).getAttribute('href')).toBe('/ner.html');
  });

  it.each([
    ['empreinte', /Le fichier reçu n'est pas celui attendu/],
    ['reseau', /Le téléchargement a échoué/],
    ['stockage', /Le navigateur a refusé de conserver le modèle/],
  ] as const)('explique un échec « %s » et permet de réessayer', async (raison, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const installer = vi.fn(async () => { throw new EchecInstallation(raison, 'config.json'); });
    renderAvecI18n(<PageInstallation stockages={fauxStockages().stockages} installer={installer} />);
    await waitFor(() => expect(carte('fr').getByRole('button', { name: BOUTON })).toBeTruthy());
    fireEvent.click(carte('fr').getByRole('button', { name: BOUTON }));
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(carte('fr').getByRole('button', { name: BOUTON })).toBeTruthy();
  });

  it('traite une erreur inattendue comme une panne de téléchargement', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderAvecI18n(<PageInstallation stockages={fauxStockages().stockages} installer={async () => { throw new Error('?'); }} />);
    await waitFor(() => expect(carte('fr').getByRole('button', { name: BOUTON })).toBeTruthy());
    fireEvent.click(carte('fr').getByRole('button', { name: BOUTON }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Le téléchargement a échoué/);
  });

  it('reconnaît un modèle déjà installé et permet de le supprimer sans toucher à l’autre', async () => {
    const { stockages, contenu } = stockagesRemplis(MODELE_FR, MODELE_EN);
    renderAvecI18n(<PageInstallation stockages={stockages} installer={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByText(/Modèle installé dans ce navigateur/)).toHaveLength(2));
    fireEvent.click(carte('fr').getByRole('button', { name: 'Supprimer le modèle' }));
    expect(await carte('fr').findByRole('button', { name: BOUTON })).toBeTruthy();
    expect(contenu.size).toBe(MODELE_EN.fichiers.length);
    expect(carte('en').getByText(/Modèle installé dans ce navigateur/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Aller à la détection avancée/ })).toBeTruthy();
  });

  it('montre d’abord le modèle de la langue demandée par la page de détection', async () => {
    window.history.pushState({}, '', '/installer-modele.html?langue=en');
    try {
      renderAvecI18n(<PageInstallation stockages={fauxStockages().stockages} installer={vi.fn()} />);
      const cartes = document.querySelectorAll('[data-langue]');
      expect([...cartes].map(c => c.getAttribute('data-langue'))).toEqual(['en', 'fr']);
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it('prévient si le navigateur ne peut pas conserver le modèle', async () => {
    renderAvecI18n(<PageInstallation stockages={undefined} installer={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toMatch(/ne permet pas de conserver le modèle/);
    expect(screen.queryByRole('button', { name: BOUTON })).toBeNull();
  });

  it('prévient aussi si le stockage refuse de s’ouvrir', async () => {
    const ferme = { open: async () => { throw new Error('interdit'); } };
    renderAvecI18n(<PageInstallation stockages={ferme} installer={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByRole('alert')[0].textContent).toMatch(/ne permet pas de conserver le modèle/));
  });
});
