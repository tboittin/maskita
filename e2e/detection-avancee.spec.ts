import { test, expect } from '@playwright/test';

/**
 * MSK-004 — Détection avancée (CamemBERT-NER) sur la page ner.html.
 * La page par défaut ne change pas : aucun panneau, CSP connect-src 'none'.
 * L'installation du modèle et le parcours complet sont dans
 * installation-modele.spec.ts.
 */
test.use({ locale: 'fr-FR' });

test('la page par défaut garde connect-src none et ne propose pas la détection avancée', async ({ page }) => {
  await page.goto('/');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("connect-src 'none'");
  await expect(page.getByRole('button', { name: /Activer la détection avancée/ })).toHaveCount(0);
});

test('un lien mène de la page par défaut à ner.html, et retour', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Essayer la détection avancée/ }).click();
  await expect(page).toHaveURL(/\/ner\.html$/);
  await expect(page.getByRole('link', { name: /Installer le modèle/ })).toBeVisible();
  await page.getByRole('link', { name: /Revenir à Maskita/ }).click();
  await expect(page.getByRole('link', { name: /Essayer la détection avancée/ })).toBeVisible();
});

test('ner.html a son propre CSP et ne demande jamais le modèle au site', async ({ page }) => {
  const requetes: string[] = [];
  page.on('request', r => requetes.push(r.url()));
  await page.goto('/ner.html');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("'wasm-unsafe-eval'");
  await expect(page.getByRole('link', { name: /Installer le modèle/ })).toBeVisible();
  expect(requetes.some(u => u.includes('/modeles/') || u.includes('/ort/'))).toBe(false);
});

test('ner.html prévient sans rien télécharger si le navigateur ne gère pas WebAssembly', async ({ page }) => {
  // Simule un navigateur sans WebAssembly (ancien, ou Mode Isolement d'Apple)
  await page.addInitScript(() => { delete (globalThis as { WebAssembly?: unknown }).WebAssembly; });
  const requetes: string[] = [];
  page.on('request', r => requetes.push(r.url()));
  await page.goto('/ner.html');
  await expect(page.getByText(/Votre navigateur ne permet pas la détection avancée/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Activer la détection avancée/ })).toHaveCount(0);
  expect(requetes.some(u => u.includes('/modeles/') || u.includes('/ort/'))).toBe(false);
});
