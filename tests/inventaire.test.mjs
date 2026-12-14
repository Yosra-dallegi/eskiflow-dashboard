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
const REPO_PERMISSIONS_FILE = 'perms.json';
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
  INVENTAIRE_LOGISTIQUE_EMAILS,
  isKnownUser,
  buildAuthUser,
  parseFrigosInventaireRows
};
`;

const stripped = module.stripTypeScriptTypes(combinedTs, { mode: 'strip' });
const mod = await import(`data:text/javascript;base64,${Buffer.from(stripped, 'utf8').toString('base64')}`);

test('pInventaire RBAC allows Directeurs (without Rafik) and Bechir, Tawef, Zaineb; denies Rafik, CDZ, and SUP', () => {
  // Simuler un cdz_permissions.json existant sur disque ne contenant ni Bechir/Tawef ni pInventaire pour Zaineb
  mod.setMockPerms({
    'rafik.khefifi@vilavi.tn': {
      allowedModules: ['pOverview'],
      allowedTeamEmails: [],
      isGlobalManager: true,
      nom: 'Rafik Khefifi',
      role: 'Manager Opérations'
    },
    'zaineb.zarrouki@vilavi.tn': {
      allowedModules: ['pOverview', 'pFrigos'],
      allowedTeamEmails: [],
      isGlobalManager: true,
      nom: 'Zaineb Zarrouki',
      role: 'Back-Office National'
    }
  });

  const yosra = mod.buildAuthUser('yosra.dallegi@vilavi.tn');
  const sofiene = mod.buildAuthUser('sofiene.gafsi@vilavi.tn');
  const adnen = mod.buildAuthUser('adnen.belhadjyahia@vilavi.tn');
  const oubaied = mod.buildAuthUser('oubaiedallah.woissoissi@vilavi.tn');
  const rafik = mod.buildAuthUser('rafik.khefifi@vilavi.tn');

  for (const dir of [yosra, sofiene, adnen, oubaied]) {
    assert.equal(dir.canAccessInventaire, true, `${dir.email} should access Inventaire`);
    assert.equal(dir.allowedModules.includes('pInventaire'), true, `${dir.email} missing pInventaire`);
  }

  // Rafik ne doit plus voir l'Inventaire Frigos ni Visites Confidentielles
  assert.equal(rafik.canAccessInventaire, false);
  assert.equal(rafik.allowedModules.includes('pInventaire'), false);
  assert.deepEqual(rafik.allowedModules, ['pOverview']);
  assert.equal(rafik.canAccessVisites, false);

  // Comptes Service Logistique & coordination configurés : Bechir, Tawef, Zaineb
  for (const em of ['bechir.h@vilavi.tn', 'tawef.khlifi@vilavi.tn']) {
    assert.equal(mod.isKnownUser(em), true, `${em} should be known`);
    const u = mod.buildAuthUser(em);
    assert.equal(u.canAccessInventaire, true, `${em} should access Inventaire`);
    assert.equal(u.canAccessVisites, false, `${em} must not access Visites`);
    assert.deepEqual(u.allowedModules, ['pInventaire']);
  }

  const zaineb = mod.buildAuthUser('zaineb.zarrouki@vilavi.tn');
  assert.equal(zaineb.canAccessInventaire, true);
  assert.equal(zaineb.canAccessVisites, false);
  assert.deepEqual(zaineb.allowedModules, ['pOverview', 'pFrigos', 'pInventaire']);

  // CDZ and SUP must not access Inventaire by default
  const cdz = mod.buildAuthUser('mohamed.jouini@vilavi.tn');
  const sup = mod.buildAuthUser('seif.ayari@vilavi.tn');
  assert.equal(cdz.canAccessInventaire, false);
  assert.equal(cdz.allowedModules.includes('pInventaire'), false);
  assert.equal(sup.canAccessInventaire, false);
  assert.equal(sup.allowedModules.includes('pInventaire'), false);

  // Vérifier que la création d'un seul compte personnalisé dans perms.json n'écrase pas DEFAULT_SERVER_PERMISSIONS
  mod.setMockPerms({
    'nouveau.logistique@vilavi.tn': {
      allowedModules: ['pInventaire'],
      allowedTeamEmails: [],
      isGlobalManager: false,
      nom: 'Nouveau Logistique',
      role: 'Service Logistique'
    }
  });
  const rafikAfter = mod.buildAuthUser('rafik.khefifi@vilavi.tn');
  assert.deepEqual(rafikAfter.allowedModules, ['pOverview']);
  assert.equal(rafikAfter.canAccessInventaire, false);
  const zainebAfter = mod.buildAuthUser('zaineb.zarrouki@vilavi.tn');
  assert.equal(zainebAfter.isGlobalManager, true);
  assert.deepEqual(zainebAfter.allowedModules, ['pOverview', 'pFrigos', 'pInventaire']);
  const customNew = mod.buildAuthUser('nouveau.logistique@vilavi.tn');
  assert.equal(customNew.canAccessInventaire, true);
  assert.deepEqual(customNew.allowedModules, ['pInventaire']);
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
  assert.equal(inv2.nbNeuf, 0);
  assert.equal(inv2.critiqueOk, true);
  assert.equal(inv2.statutFrigo, 'À réparer');
  assert.equal(inv2.etatGlobal, 'Urgent');
  assert.equal(inv2.heure, '14:00');

  const inv3 = items[1];
  assert.equal(inv3.nbNonReparable, 1);
  assert.equal(inv3.critiqueOk, true);
  assert.equal(inv3.statutFrigo, 'À réparer');
  assert.equal(inv3.etatGlobal, 'Non réparable');
  assert.equal(inv3.statut, 'Ferraille');

  const inv1 = items[2];
  assert.equal(inv1.utilisateur, 'iheb.ayari@vilavi.tn');
  assert.equal(inv1.depot, 'TUN');
  assert.equal(inv1.nbBonEtat, 15);
  assert.equal(inv1.nbNeuf, 1);
  assert.equal(inv1.critiqueOk, true);
  assert.equal(inv1.statutFrigo, 'Disponible');
  assert.equal(inv1.etatGlobal, 'Bon état');
});

test('AppSheet Statut_Frigo branches match identically on server parser and client helper', async () => {
  const helpersTs = fs.readFileSync(path.resolve(rootDir, 'src', 'utils', 'helpers.ts'), 'utf8');
  const helpersJs = module.stripTypeScriptTypes(helpersTs, { mode: 'strip' });
  const clientHelpers = await import(`data:text/javascript;base64,${Buffer.from(helpersJs, 'utf8').toString('base64')}`);

  const header = [
    'ID_Inventaire', 'Date_Inventaire', 'Utilisateur', 'Depot', 'Numero_Serie', 'Habillage', 'Image',
    'Diagnostic Externe :',
    'Vitre', 'Cles', 'Roues', 'Carrosserie', 'Poignees', 'Cache_Moteur', 'Afficheur', 'LED',
    'Diagnostic Interne :',
    'Compresseur', 'Bouchage', 'Transformateur', 'Cable', 'Fuite', 'Thermostat', 'Panne_Elec',
    'Statut'
  ];

  const makeRow = (id, ext, intl) => [
    id, 45800, 'bechir.h@vilavi.tn', 'TUN', `SN-${id}`, 'ESKIMO', '',
    '', ...ext,
    '', ...intl,
    ''
  ];

  const allNeuf = makeRow('NEUF', Array(8).fill('Neuf'), Array(7).fill('Neuf'));
  const allNR = makeRow('NR15', Array(8).fill('Non réparable'), Array(7).fill('Non réparable'));
  const allBon = makeRow('DISP', Array(8).fill('En bon état'), ['Neuf', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état']);
  // Critique_OK = true (Fuite bon état, Compresseur != NR, Bouchage != NR) => À réparer
  const critOk = makeRow('REP', ['Intervention urgente', ...Array(7).fill('En bon état')], Array(7).fill('En bon état'));
  // Critique_OK = false (Fuite = Intervention urgente), Nb_Bon = 0 => Ferraille
  const zeroBon = makeRow('FER0', Array(8).fill('Intervention urgente'), Array(7).fill('Intervention urgente'));
  // Critique_OK = false (Compresseur = Non réparable), Nb_Bon > 0 => Irréparable
  const irrComp = makeRow('IRR', Array(8).fill('En bon état'), ['Non réparable', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état', 'En bon état']);

  const parsed = await mod.parseFrigosInventaireRows([header, allNeuf, allNR, allBon, critOk, zeroBon, irrComp]);
  const byId = Object.fromEntries(parsed.map((x) => [x.id, x]));

  assert.equal(byId.NEUF.nbNeuf, 15);
  assert.equal(byId.NEUF.statutFrigo, 'Neuf');

  assert.equal(byId.NR15.nbNonReparable, 15);
  assert.equal(byId.NR15.statutFrigo, 'Ferraille');

  assert.equal(byId.DISP.nbBonEtat, 15);
  assert.equal(byId.DISP.statutFrigo, 'Disponible');

  assert.equal(byId.REP.critiqueOk, true);
  assert.equal(byId.REP.statutFrigo, 'À réparer');

  assert.equal(byId.FER0.critiqueOk, false);
  assert.equal(byId.FER0.nbBonEtat, 0);
  assert.equal(byId.FER0.statutFrigo, 'Ferraille');

  assert.equal(byId.IRR.critiqueOk, false);
  assert.equal(byId.IRR.nbBonEtat, 14);
  assert.equal(byId.IRR.statutFrigo, 'Irréparable');
  // 11 pièces physiques disponibles (12 pièces physiques moins Compresseur qui est Non réparable)
  assert.equal(byId.IRR.piecesRechange.length, 11);
  assert.equal(byId.IRR.piecesRechange.some((p) => p.label === 'Compresseur'), false);
  assert.equal(byId.IRR.piecesRechange.some((p) => p.label === 'Thermostat'), true);
  assert.equal(byId.IRR.piecesRechange.some((p) => p.label === 'Vitre'), true);

  // Les frigos non-Irréparables ne doivent pas lister de pièces de rechange
  assert.deepEqual(byId.NEUF.piecesRechange, []);
  assert.deepEqual(byId.DISP.piecesRechange, []);
  assert.deepEqual(byId.REP.piecesRechange, []);
  assert.deepEqual(byId.NR15.piecesRechange, []);

  // Vérifier que computeInventaireStatutFrigo() côté front donne exactement les mêmes résultats
  for (const srvItem of parsed) {
    const staleCached = { ...srvItem, statutFrigo: undefined, nbNeuf: undefined, critiqueOk: undefined, piecesRechange: undefined };
    const recomputed = clientHelpers.computeInventaireStatutFrigo(staleCached);
    assert.equal(recomputed.statutFrigo, srvItem.statutFrigo);
    assert.equal(recomputed.nbBonEtat, srvItem.nbBonEtat);
    assert.equal(recomputed.nbNeuf, srvItem.nbNeuf);
    assert.equal(recomputed.nbNonReparable, srvItem.nbNonReparable);
    assert.equal(recomputed.critiqueOk, srvItem.critiqueOk);
    assert.deepEqual(recomputed.piecesRechange, srvItem.piecesRechange);
  }
});

test('server.js contains compiled pInventaire route and helpers', () => {
  assert.ok(serverJs.includes('loadFrigosInventairePayload'), 'server.js missing loadFrigosInventairePayload');
  assert.ok(serverJs.includes('parseFrigosInventaireRows'), 'server.js missing parseFrigosInventaireRows');
  assert.ok(serverJs.includes('1v8PH9H7-huFoYPdh_ixuT8GGqyxKY1N1ob_S0hNI4NQ'), 'server.js missing Inventaire spreadsheet ID');
  assert.ok(serverJs.includes("type === 'inventaire'"), 'server.js missing /api/sync-drive?type=inventaire route');
});
