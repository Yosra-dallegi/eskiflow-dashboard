import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const serverTs = fs.readFileSync(path.resolve(rootDir, 'server.ts'), 'utf8');
const serverJs = fs.readFileSync(path.resolve(rootDir, 'server.js'), 'utf8');

function extractSlice(startMarker, endMarker) {
  const start = serverTs.indexOf(startMarker);
  const end = serverTs.indexOf(endMarker, start);
  assert.ok(start !== -1 && end > start, `Markers not found: ${startMarker} -> ${endMarker}`);
  return serverTs.slice(start, end);
}

const rbacBlock = extractSlice(
  'type ModuleKey =',
  '\n// =========================================================================\n// SESSION SECRET'
);
const normBlock = extractSlice('function norm(', '\nconst FRZ_CHAMPS');
const headerIdxBlock = extractSlice('function buildHeaderIndex(', '\nconst yieldToEventLoop');
const frzChampsMatch = serverTs.match(/const FRZ_CHAMPS:[\s\S]*?\n\};/);
assert.ok(frzChampsMatch, 'FRZ_CHAMPS not found');

const dateParseBlock = extractSlice(
  'function parseFrigoMouvementDate(',
  '\n/**\n * Parse FREEZER_LIV'
);
const invBlock = extractSlice(
  'const INVENTAIRE_EXT_KEYS =',
  '\nasync function loadFrigosInventairePayload('
);

const combinedTs = `
let __mockPerms = {};
const readJsonFile = (p, f) => (p === 'perms.json' ? __mockPerms : f);
const PERMISSIONS_FILE = 'perms.json';
const MANAGERS_FILE = 'mgrs.json';
const PASSWORDS_FILE = 'pwds.json';
const yieldToEventLoop = async () => {};
${normBlock}
${frzChampsMatch[0]}
${headerIdxBlock}
${rbacBlock}
${dateParseBlock}
${invBlock}
export function setMockPerms(next) {
  __mockPerms = next || {};
  permissionsCache = undefined;
}
export {
  INVENTAIRE_DIRECTEUR_EMAILS,
  isKnownUser,
  buildAuthUser,
  parseFrigosInventaireRows
};
`;

const stripped = module.stripTypeScriptTypes(combinedTs, { mode: 'strip' });
const mod = await import(`data:text/javascript;base64,${Buffer.from(stripped, 'utf8').toString('base64')}`);

test('pInventaire RBAC allows Directeurs and Service Logistique, denies CDZ and SUP', () => {
  mod.setMockPerms({});

  const yosra = mod.buildAuthUser('yosra.dallegi@vilavi.tn');
  const sofiene = mod.buildAuthUser('sofiene.gafsi@vilavi.tn');
  const adnen = mod.buildAuthUser('adnen.belhadjyahia@vilavi.tn');
  const oubaied = mod.buildAuthUser('oubaiedallah.woissoissi@vilavi.tn');
  const rafik = mod.buildAuthUser('rafik.khefifi@vilavi.tn');

  for (const dir of [yosra, sofiene, adnen, oubaied, rafik]) {
    assert.equal(dir.canAccessInventaire, true, `${dir.email} should access Inventaire`);
    assert.equal(dir.allowedModules.includes('pInventaire'), true, `${dir.email} missing pInventaire`);
  }

  // Rafik has Inventaire (Directeur) but NOT Visites Confidentielles
  assert.equal(rafik.canAccessVisites, false);

  // CDZ and SUP must not access Inventaire by default
  const cdz = mod.buildAuthUser('mohamed.jouini@vilavi.tn');
  const sup = mod.buildAuthUser('seif.ayari@vilavi.tn');
  assert.equal(cdz.canAccessInventaire, false);
  assert.equal(cdz.allowedModules.includes('pInventaire'), false);
  assert.equal(sup.canAccessInventaire, false);
  assert.equal(sup.allowedModules.includes('pInventaire'), false);

  // Dynamic Service Logistique account stored in cdz_permissions.json
  mod.setMockPerms({
    'logistique@vilavi.tn': {
      name: 'Responsable Logistique',
      role: 'Service Logistique',
      isGlobalManager: false,
      allowedCdz: [],
      allowedSuperviseurs: [],
      allowedModules: ['pInventaire']
    }
  });

  assert.equal(mod.isKnownUser('logistique@vilavi.tn'), true);
  const logUser = mod.buildAuthUser('logistique@vilavi.tn');
  assert.equal(logUser.role, 'Service Logistique');
  assert.equal(logUser.canAccessInventaire, true);
  assert.equal(logUser.canAccessVisites, false);
  assert.deepEqual(logUser.allowedModules, ['pInventaire']);
});

test('parseFrigosInventaireRows parses diagnostics, computes global status, and sorts newest-first', async () => {
  const rows = [
    [
      'ID_Inventaire', 'Date_Inventaire', 'Utilisateur', 'Depot', 'Numero_Serie', 'Habillage', 'Image',
      'Diagnostic Externe :',
      'Vitre', 'Cles', 'Roues', 'Carrosserie', 'Poignees', 'Cache_Moteur', 'Afficheur', 'LED',
      'Diagnostic Interne :',
      'Compresseur', 'Bouchage', 'Transformateur', 'Cable', 'Fuite', 'Thermostat', 'Panne_Elec',
      'Statut'
    ],
    // Older item - En bon état
    [
      'INV001',
      45790 + 9 / 24,
      'Iheb.Ayari@vilavi.tn',
      'tun',
      '20190001',
      'ESKIMO',
      '',
      '',
      'En bon état', 'Neuf', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état',
      '',
      'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état',
      ''
    ],
    // Same day later time - Urgent (1 urgent + 2 planifier)
    [
      'INV002',
      45794 + 14 / 24,
      'maher.benmansour@vilavi.tn',
      'SFX',
      '20190002',
      'MAGNUM',
      'https://example.com/img2.jpg',
      '',
      'Intervention urgente', 'En bon état', 'Intervention à planifier', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état',
      '',
      'En bon état', 'En bon état', 'Intervention à planifier', 'En bon état', 'En bon état', 'En bon état', 'En bon état',
      'À réparer'
    ],
    // Same day earlier time - Non réparable via Ferraille statut + Non réparable diagnostic
    [
      'INV003',
      45794 + 8 / 24,
      'surgele.sahline@lumiere.tn',
      'MON',
      '20190003',
      'WALLS',
      '',
      '',
      'Non réparable', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état',
      '',
      'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état',
      'Ferraille'
    ]
  ];

  const items = await mod.parseFrigosInventaireRows(rows);
  assert.equal(items.length, 3);

  // Sorted newest-first: INV002 (14h day 45794) -> INV003 (08h day 45794) -> INV001 (day 45790)
  assert.deepEqual(items.map((x) => x.id), ['INV002', 'INV003', 'INV001']);

  const inv2 = items[0];
  assert.equal(inv2.depot, 'SFX');
  assert.equal(inv2.serial, '20190002');
  assert.equal(inv2.nbUrgent, 1);
  assert.equal(inv2.nbPlanifier, 2);
  assert.equal(inv2.nbBonEtat, 12);
  assert.equal(inv2.etatGlobal, 'Urgent');
  assert.equal(inv2.heure, '14:00');

  const inv3 = items[1];
  assert.equal(inv3.nbNonReparable, 1);
  assert.equal(inv3.etatGlobal, 'Non réparable');
  assert.equal(inv3.statut, 'Ferraille');

  const inv1 = items[2];
  assert.equal(inv1.utilisateur, 'iheb.ayari@vilavi.tn');
  assert.equal(inv1.depot, 'TUN');
  assert.equal(inv1.nbBonEtat, 15);
  assert.equal(inv1.etatGlobal, 'Bon état');
});

test('server.js contains compiled pInventaire route and helpers', () => {
  assert.ok(serverJs.includes('loadFrigosInventairePayload'), 'server.js missing loadFrigosInventairePayload');
  assert.ok(serverJs.includes('parseFrigosInventaireRows'), 'server.js missing parseFrigosInventaireRows');
  assert.ok(serverJs.includes('1v8PH9H7-huFoYPdh_ixuT8GGqyxKY1N1ob_S0hNI4NQ'), 'server.js missing Inventaire spreadsheet ID');
  assert.ok(serverJs.includes("type === 'inventaire'"), 'server.js missing /api/sync-drive?type=inventaire route');
});
