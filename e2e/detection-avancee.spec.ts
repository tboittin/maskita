import { test, expect } from '@playwright/test';

/**
 * MSK-004 — Détection avancée (un modèle par langue de document) sur la page ner.html.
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

test('ner.html devine la langue du document et propose le modèle de cette langue', async ({ page }) => {
  const requetes: string[] = [];
  page.on('request', r => requetes.push(r.url()));
  await page.goto('/ner.html');
  const choix = page.getByRole('combobox', { name: 'Langue du document' });
  await expect(choix).toHaveValue('fr');
  await page.locator('input[type=file][accept=".docx,.txt,.md"]').setInputFiles({
    name: 'report.md', mimeType: 'text/markdown',
    buffer: Buffer.from('Ms. Carter presents with anxiety. She is married to Daniel Carter, a teacher at the high school in Portland.'),
  });
  await expect(choix).toHaveValue('en');
  await expect(page.getByText(/Détectée dans le document/)).toBeVisible();
  await expect(page.getByText(/Le modèle pour les documents en anglais n'est pas encore installé/)).toBeVisible();
  await expect(page.getByRole('link', { name: /Installer le modèle \(109 Mo/ })).toHaveAttribute('href', '/installer-modele.html?langue=en');
  // L'utilisateur peut corriger
  await choix.selectOption('fr');
  await expect(page.getByText(/documents en français/)).toBeVisible();
  await expect(page.getByText(/Détectée dans le document/)).toHaveCount(0);
  expect(requetes.some(u => u.includes('/modeles/') || u.includes('/ort/'))).toBe(false);
});
