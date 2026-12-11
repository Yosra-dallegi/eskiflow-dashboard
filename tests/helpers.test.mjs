import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');

function loadTsExports(relPath) {
  const fullPath = path.join(rootDir, relPath);
  const src = fs.readFileSync(fullPath, 'utf8')
    .replace(/^import\s+type\s+[\s\S]*?;\r?\n/gm, '');
  const stripped = module.stripTypeScriptTypes(src, { mode: 'strip' });
  const encoded = Buffer.from(stripped, 'utf8').toString('base64');
  return import(`data:text/javascript;base64,${encoded}`);
}

const helpers = await loadTsExports('src/utils/helpers.ts');

test('escapeHtml neutralizes HTML and XSS payloads', () => {
  assert.equal(helpers.escapeHtml(null), '');
  assert.equal(helpers.escapeHtml(undefined), '');
  assert.equal(
    helpers.escapeHtml('<script>alert("xss")</script> & \'test\''),
    '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;'
  );
});

test('frDate formats ISO dates in DD/MM/YYYY and handles empty values', () => {
  assert.equal(helpers.frDate(), '—');
  assert.equal(helpers.frDate(''), '—');
  assert.equal(helpers.frDate('2026-12-11'), '11/12/2026');
  assert.equal(helpers.frDate('2026-01-05T10:30:00Z'), '05/01/2026');
});

test('pct and normalizeChefZoneName compute rounded ratios and canonical chef names', () => {
  assert.equal(helpers.pct(0, 0), 0);
  assert.equal(helpers.pct(1, 3), 33);
  assert.equal(helpers.pct(2, 3), 67);
  assert.equal(helpers.normalizeChefZoneName('tarak boukottaya'), 'BOUKOTTAYA TAREK');
  assert.equal(helpers.normalizeChefZoneName('Sami Ezzar'), 'EZZAR SAMI');
  assert.equal(helpers.normalizeChefZoneName('Autre Zone'), 'Autre Zone');
});

test('filterFrigos filters by serial, chefZone, and multiple criteria', () => {
  const sample = [
    { serial: 'FRZ-001', chefZone: 'JOUINI MOHAMED', statutFrz: 'Actif', annee: '2025', contrat: 'Oui', nomRep: 'Ali', superviseur: 'Sup1', risque: 'Faible', actions: 'RAS' },
    { serial: 'FRZ-002', chefZone: 'EZZAR SAMI', statutFrz: 'Panne', annee: '2024', contrat: 'Non', nomRep: 'Sami', superviseur: 'Sup2', risque: 'Critique', actions: 'Récupérer' }
  ];
  assert.equal(helpers.filterFrigos(sample, { zSerial: '002' }).length, 1);
  assert.equal(helpers.filterFrigos(sample, { zChefs: ['JOUINI MOHAMED'], zRisques: ['Faible'] }).length, 1);
  assert.equal(helpers.filterFrigos(sample, { zChefs: ['JOUINI MOHAMED'], zRisques: ['Critique'] }).length, 0);
});
