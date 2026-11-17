import type { Stockage, Stockages } from '../ner/modele';

/** Faux stockage (Cache API) en mémoire pour les tests. */
export function fauxStockages() {
  const contenu = new Map<string, Uint8Array>();
  const stockage: Stockage = {
    match: async cle => {
      const octets = contenu.get(cle);
      return octets ? new Response(octets.slice().buffer) : undefined;
    },
    put: async (cle, reponse) => { contenu.set(cle, new Uint8Array(await reponse.arrayBuffer())); },
    delete: async cle => contenu.delete(cle),
  };
  const ouverts: string[] = [];
  const stockages: Stockages = { open: async nom => { ouverts.push(nom); return stockage; } };
  return { stockages, stockage, contenu, ouverts };
}
