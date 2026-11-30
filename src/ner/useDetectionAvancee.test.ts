import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useDetectionAvancee, type FabriqueWorker } from './useDetectionAvancee';
import type { MessageDuWorker, MessageVersWorker } from './messages';

/** Faux worker : garde les messages reçus et permet d'en émettre. */
function fauxWorker() {
  const recus: MessageVersWorker[] = [];
  let ecouteur: ((e: MessageEvent<MessageDuWorker>) => void) | null = null;
  const worker = {
    postMessage: (m: MessageVersWorker) => { recus.push(m); },
    terminate: vi.fn(),
    addEventListener: (_: string, f: EventListener) => { ecouteur = f as never; },
  };
  const emettre = (m: MessageDuWorker) => act(() => { ecouteur?.({ data: m } as MessageEvent<MessageDuWorker>); });
  return { worker, recus, emettre };
}

const compatible = () => ({ ok: true, memoireFaible: false });
const installe = () => Promise.resolve(true);

/** Monte le hook avec un modèle installé et attend la fin de la vérification. */
async function monterInstalle(fabrique: FabriqueWorker) {
  const rendu = renderHook(() => useDetectionAvancee(fabrique, compatible, installe));
  await waitFor(() => expect(rendu.result.current.etat).toBe('inactif'));
  return rendu;
}

describe('useDetectionAvancee', () => {
  it('reste inactif et ne télécharge rien si le navigateur est incompatible', () => {
    const fabrique = vi.fn();
    const { result } = renderHook(() =>
      useDetectionAvancee(fabrique as unknown as FabriqueWorker, () => ({ ok: false, raison: 'simd' as const, memoireFaible: false })));
    expect(result.current.etat).toBe('incompatible');
    act(() => result.current.activer());
    expect(result.current.etat).toBe('incompatible');
    expect(fabrique).not.toHaveBeenCalled();
  });

  it('ne crée aucun worker tant que la détection n’est pas activée', async () => {
    const fabrique = vi.fn();
    const { result } = await monterInstalle(fabrique as unknown as FabriqueWorker);
    expect(result.current.etat).toBe('inactif');
    expect(fabrique).not.toHaveBeenCalled();
  });

  it('signale un modèle absent et refuse alors de s’activer', async () => {
    const fabrique = vi.fn();
    const { result } = renderHook(() =>
      useDetectionAvancee(fabrique as unknown as FabriqueWorker, compatible, () => Promise.resolve(false)));
    expect(result.current.etat).toBe('verification');
    act(() => result.current.activer());
    expect(fabrique).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.etat).toBe('absent'));
    act(() => result.current.activer());
    expect(result.current.etat).toBe('absent');
    expect(fabrique).not.toHaveBeenCalled();
  });

  it('considère le modèle absent si le stockage est inaccessible', async () => {
    const { result } = renderHook(() =>
      useDetectionAvancee(vi.fn() as unknown as FabriqueWorker, compatible, () => Promise.reject(new Error('refusé'))));
    await waitFor(() => expect(result.current.etat).toBe('absent'));
  });

  it('reste inerte sur la page par défaut : aucune lecture du stockage', () => {
    const verifierInstallation = vi.fn(installe);
    const { result } = renderHook(() =>
      useDetectionAvancee(vi.fn() as unknown as FabriqueWorker, compatible, verifierInstallation, false));
    expect(result.current.etat).toBe('inactif');
    expect(verifierInstallation).not.toHaveBeenCalled();
  });

  it('repasse à « absent » si le worker ne trouve plus le modèle', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { worker, emettre } = fauxWorker();
    const { result } = await monterInstalle(() => worker);
    act(() => result.current.activer());
    emettre({ type: 'erreur', message: 'modele-absent' });
    expect(result.current.etat).toBe('absent');
    expect(result.current.erreur).toBeNull();
  });

  it('suit le chargement puis passe à prêt', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const { worker, recus, emettre } = fauxWorker();
    const { result } = await monterInstalle(() => worker);
    act(() => result.current.activer());
    expect(result.current.etat).toBe('chargement');
    expect(recus).toEqual([{ type: 'charger' }]);
    emettre({ type: 'progression', fichier: 'a', charge: 25, total: 100 });
    emettre({ type: 'progression', fichier: 'b', charge: 0, total: 100 });
    expect(result.current.progression).toBe(13);
    emettre({ type: 'pret', dureeMs: 10 });
    expect(result.current.etat).toBe('pret');
    expect(result.current.progression).toBe(100);
  });

  it('renvoie les entités sous forme de détections Maskita', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'table').mockImplementation(() => {});
    const { worker, recus, emettre } = fauxWorker();
    const { result } = await monterInstalle(() => worker);
    let promesse!: Promise<unknown>;
    act(() => { promesse = result.current.analyser('Sophie à Lyon'); });
    const id = (recus[0] as { id: number }).id;
    emettre({
      type: 'resultat', id, morceaux: 1, dureeMs: 5,
      entites: [
        { valeur: 'Sophie', etiquette: 'PER', debut: 0, fin: 6, score: 0.9 },
        { valeur: 'Lyon', etiquette: 'LOC', debut: 9, fin: 13, score: 0.9 },
        { valeur: 'X', etiquette: 'MISC', debut: 0, fin: 1, score: 0.9 },
      ],
    });
    await expect(promesse).resolves.toEqual([
      { valeur: 'Sophie', type: 'PERSONNE', position: 0, longueur: 6 },
      { valeur: 'Lyon', type: 'LIEU', position: 9, longueur: 4 },
    ]);
  });

  it('signale une erreur de chargement', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { worker, emettre } = fauxWorker();
    const { result } = await monterInstalle(() => worker);
    act(() => result.current.activer());
    emettre({ type: 'erreur', message: 'introuvable' });
    expect(result.current.etat).toBe('erreur');
    expect(result.current.erreur).toBe('introuvable');
  });
});
