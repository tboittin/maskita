import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { PageInstallation } from './PageInstallation';
import { EchecInstallation, type OptionsInstallation } from './installer';
import { FICHIERS, cleStockage } from '../ner/modele';
import { fauxStockages } from '../test/fauxStockage';
import { renderAvecI18n } from '../test/renderAvecI18n';

const BOUTON = 'Télécharger et installer le modèle';

function stockagesRemplis() {
  const faux = fauxStockages();
  for (const f of FICHIERS) faux.contenu.set(cleStockage(f), new Uint8Array(1));
  return faux;
}

describe('PageInstallation', () => {
  it('propose l’installation quand le modèle est absent, sans rien télécharger', async () => {
    const installer = vi.fn();
    const { container } = renderAvecI18n(<PageInstallation stockages={fauxStockages().stockages} installer={installer} />);
    expect(await screen.findByRole('button', { name: BOUTON })).toBeTruthy();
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
    fireEvent.click(await screen.findByRole('button', { name: BOUTON }));
    expect(await screen.findByText('Téléchargement du modèle… 42 %')).toBeTruthy();
    expect(screen.queryByRole('button', { name: BOUTON })).toBeNull();
    terminer();
    expect(await screen.findByText(/Modèle installé dans ce navigateur/)).toBeTruthy();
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
    fireEvent.click(await screen.findByRole('button', { name: BOUTON }));
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(screen.getByRole('button', { name: BOUTON })).toBeTruthy();
  });

  it('traite une erreur inattendue comme une panne de téléchargement', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderAvecI18n(<PageInstallation stockages={fauxStockages().stockages} installer={async () => { throw new Error('?'); }} />);
    fireEvent.click(await screen.findByRole('button', { name: BOUTON }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Le téléchargement a échoué/);
  });

  it('reconnaît un modèle déjà installé et permet de le supprimer', async () => {
    const { stockages, contenu } = stockagesRemplis();
    renderAvecI18n(<PageInstallation stockages={stockages} installer={vi.fn()} />);
    expect(await screen.findByText(/Modèle installé dans ce navigateur/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le modèle' }));
    expect(await screen.findByRole('button', { name: BOUTON })).toBeTruthy();
    expect(contenu.size).toBe(0);
  });

  it('prévient si le navigateur ne peut pas conserver le modèle', async () => {
    renderAvecI18n(<PageInstallation stockages={undefined} installer={vi.fn()} />);
    expect(screen.getByRole('alert').textContent).toMatch(/ne permet pas de conserver le modèle/);
    expect(screen.queryByRole('button', { name: BOUTON })).toBeNull();
  });

  it('prévient aussi si le stockage refuse de s’ouvrir', async () => {
    const ferme = { open: async () => { throw new Error('interdit'); } };
    renderAvecI18n(<PageInstallation stockages={ferme} installer={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/ne permet pas de conserver le modèle/));
  });
});
