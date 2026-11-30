import { test, expect, type Page } from '@playwright/test';

/**
 * Installation du modèle de la détection avancée (installer-modele.html).
 *
 * Le modèle n'est plus servi par le site : la page d'installation le
 * télécharge depuis Hugging Face, vérifie les empreintes et le range dans le
 * navigateur ; ner.html le relit sans aucune requête externe.
 *
 * Les tests de sécurité tournent toujours, avec Hugging Face simulé. Le
 * parcours complet télécharge le vrai modèle (111 Mo) depuis le vrai
 * Hugging Face : il est sauté sauf si MODELE_E2E=1 (voir
 * docs/detection-avancee.md). Il vérifie aussi que la CSP laisse passer les
 * serveurs de distribution actuels de Hugging Face.
 */
test.use({ locale: 'fr-FR' });

const VRAI_MODELE = process.env.MODELE_E2E === '1';
/** Hôtes autorisés par la CSP de la page d'installation. */
const HOTE_HF = /^https:\/\/(huggingface\.co|([a-z0-9-]+\.)+hf\.co)\//;
const CORS = { 'access-control-allow-origin': '*' };

const TEXTE = [
  'Patient : Sophie Lambert, suivie au cabinet de Lyon.',
  '',
  'Elle vit avec son frère Julien Lambert depuis mars.',
].join('\n');

const TEXTE_ANGLAIS = [
  'Patient: Emily Carter, seen at the clinic in Portland.',
  '',
  'She lives with her brother Daniel Carter. The Beck Anxiety Inventory score is 28.',
].join('\n');

/** Note toutes les requêtes qui sortent du site. */
function suivreSorties(page: Page): string[] {
  const sorties: string[] = [];
  page.on('request', r => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) sorties.push(r.url()); });
  return sorties;
}

const clesStockees = (page: Page) =>
  page.evaluate(async () => (await (await caches.open('maskita-modele-ner-v1')).keys()).map(r => new URL(r.url).pathname));

test('la page d’installation a sa propre CSP et ne propose aucun dépôt de document', async ({ page }) => {
  const sorties = suivreSorties(page);
  await page.goto('/installer-modele.html');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("connect-src 'self' https://huggingface.co https://*.hf.co;");
  expect(csp).toContain("script-src 'self';");
  expect(csp).toContain("worker-src 'none'");
  // Un bouton par modèle : français et anglais
  await expect(page.getByRole('button', { name: 'Télécharger et installer le modèle' })).toHaveCount(2);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  // Rien n'est téléchargé avant le clic
  expect(sorties).toEqual([]);
});

test('la page d’installation ne peut contacter que Hugging Face', async ({ page }) => {
  await page.route('https://exemple-pirate.test/**', r => r.fulfill({ status: 200, headers: CORS, body: 'ok' }));
  await page.goto('/installer-modele.html');
  const resultat = await page.evaluate(() =>
    fetch('https://exemple-pirate.test/vol', { method: 'POST', body: 'x' }).then(() => 'envoyé', () => 'bloqué'));
  expect(resultat).toBe('bloqué');
});

test('ner.html ne peut pas contacter Hugging Face et renvoie vers l’installation', async ({ page }) => {
  await page.route('https://huggingface.co/**', r => r.fulfill({ status: 200, headers: CORS, body: 'ok' }));
  const sorties = suivreSorties(page);
  await page.goto('/ner.html');
  const resultat = await page.evaluate(() =>
    fetch('https://huggingface.co/api/whoami', { method: 'POST', body: 'x' }).then(() => 'envoyé', () => 'bloqué'));
  expect(resultat).toBe('bloqué');
  await expect(page.getByText("Le modèle pour les documents en français n'est pas encore installé dans ce navigateur.")).toBeVisible();
  await expect(page.getByRole('button', { name: /Activer la détection avancée/ })).toHaveCount(0);
  await page.getByRole('link', { name: /Installer le modèle/ }).click();
  await expect(page).toHaveURL(/\/installer-modele\.html\?langue=fr$/);
  expect(sorties).toEqual([]);
});

test('un fichier modifié est refusé et rien n’est installé', async ({ page }) => {
  // Hugging Face simulé renvoie un fichier de la bonne taille mais au contenu différent
  await page.route('https://huggingface.co/**', r =>
    r.fulfill({ status: 200, headers: CORS, body: Buffer.alloc(941, 0x20) }));
  await page.goto('/installer-modele.html');
  await page.getByRole('button', { name: 'Télécharger et installer le modèle' }).first().click();
  await expect(page.getByText("Le fichier reçu n'est pas celui attendu.", { exact: false })).toBeVisible();
  expect(await clesStockees(page)).toEqual([]);
});

test('une panne de Hugging Face est signalée et rien n’est installé', async ({ page }) => {
  await page.route('https://huggingface.co/**', r => r.fulfill({ status: 503, headers: CORS, body: '' }));
  await page.goto('/installer-modele.html');
  await page.getByRole('button', { name: 'Télécharger et installer le modèle' }).first().click();
  await expect(page.getByText('Le téléchargement a échoué.', { exact: false })).toBeVisible();
  expect(await clesStockees(page)).toEqual([]);
});

test.describe('avec le vrai Hugging Face', () => {
  // Derrière un proxy d'entreprise (ou en session cloud), le navigateur de test passe par lui.
  const proxy = process.env.HTTPS_PROXY;
  test.use(proxy ? { proxy: { server: proxy, bypass: 'localhost' }, ignoreHTTPSErrors: true } : {});

test('parcours complet : installation, puis détection sans aucune requête externe', async ({ page }) => {
  test.skip(!VRAI_MODELE, 'télécharge 2 × 110 Mo depuis Hugging Face : définir MODELE_E2E=1');
  test.setTimeout(900_000);
  const versHuggingFace = suivreSorties(page);
  await page.goto('/installer-modele.html');
  const installer = page.getByRole('button', { name: 'Télécharger et installer le modèle' });
  await installer.first().click();
  await expect(page.getByText('Modèle installé dans ce navigateur.')).toHaveCount(1, { timeout: 400_000 });
  await installer.click();
  await expect(page.getByText('Modèle installé dans ce navigateur.')).toHaveCount(2, { timeout: 400_000 });
  // Seuls Hugging Face et ses serveurs de distribution ont été contactés
  expect(versHuggingFace.length).toBeGreaterThanOrEqual(10);
  expect(versHuggingFace.filter(u => !HOTE_HF.test(u))).toEqual([]);
  const fichiers = ['config.json', 'onnx/model_quantized.onnx', 'special_tokens_map.json', 'tokenizer.json', 'tokenizer_config.json'];
  expect((await clesStockees(page)).sort()).toEqual([
    ...fichiers.map(f => `/modeles/Xenova/camembert-ner/${f}`),
    ...fichiers.map(f => `/modeles/onnx-community/deid_bert_i2b2-ONNX/${f}`),
  ].sort());

  // À partir d'ici, plus aucune requête ne doit sortir du site
  await page.getByRole('link', { name: /Aller à la détection avancée/ }).click();
  await expect(page).toHaveURL(/\/ner\.html$/);
  const sorties = suivreSorties(page);
  const versModeles: string[] = [];
  page.on('request', r => { if (r.url().includes('/modeles/')) versModeles.push(r.url()); });
  await page.locator('input[type=file][accept=".docx,.txt,.md"]').setInputFiles({
    name: 'rapport.md', mimeType: 'text/markdown', buffer: Buffer.from(TEXTE),
  });
  await page.getByRole('button', { name: /Activer la détection avancée/ }).click();
  await expect(page.getByText(/Modèle prêt/)).toBeVisible({ timeout: 150_000 });
  await page.getByRole('button', { name: "Lancer l'analyse" }).click();
  const accepter = page.getByRole('button', { name: 'Accepter Sophie Lambert' });
  await expect(accepter).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('[PERSONNE]')).toHaveCount(0);
  await accepter.click();
  await expect(page.getByText('[PERSONNE]').first()).toBeVisible();

  // Document en anglais : la langue est détectée et le modèle anglais prend le relais
  await page.goto('/ner.html');
  await page.locator('input[type=file][accept=".docx,.txt,.md"]').setInputFiles({
    name: 'report.md', mimeType: 'text/markdown', buffer: Buffer.from(TEXTE_ANGLAIS),
  });
  await expect(page.getByRole('combobox', { name: 'Langue du document' })).toHaveValue('en');
  await expect(page.getByText(/Détectée dans le document/)).toBeVisible();
  await page.getByRole('button', { name: /Activer la détection avancée/ }).click();
  await expect(page.getByText(/Modèle prêt/)).toBeVisible({ timeout: 150_000 });
  await page.getByRole('button', { name: "Lancer l'analyse" }).click();
  await expect(page.getByRole('button', { name: 'Accepter Emily Carter' })).toBeVisible({ timeout: 60_000 });
  // Le nom d'un test psychométrique n'est pas proposé
  await expect(page.getByRole('button', { name: /Accepter Beck/ })).toHaveCount(0);
  expect(sorties).toEqual([]);
  // Le modèle vient du stockage du navigateur, pas du site
  expect(versModeles).toEqual([]);

  // Un fichier abîmé dans le stockage est détecté au chargement suivant
  await page.evaluate(async () => {
    const stockage = await caches.open('maskita-modele-ner-v1');
    await stockage.put('/modeles/Xenova/camembert-ner/config.json', new Response('{"pirate":true}'));
  });
  await page.reload();
  await page.getByRole('button', { name: /Activer la détection avancée/ }).click();
  await expect(page.getByText(/n'est pas encore installé dans ce navigateur/)).toBeVisible({ timeout: 60_000 });
});
});
