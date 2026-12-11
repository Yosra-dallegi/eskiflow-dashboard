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

// Extract RBAC block
const rbacStart = serverTs.indexOf('type ModuleKey =');
const rbacEnd = serverTs.indexOf('\n// =========================================================================\n// SESSION SECRET', rbacStart);
assert.ok(rbacStart !== -1 && rbacEnd > rbacStart, 'RBAC block not found');
const rbacBlock = serverTs.slice(rbacStart, rbacEnd);

// Extract normalization / date helpers (normBlock already includes cleCode, isoDate, isoToUtcMs, isNonEmptyRow)
const normBlock = extractSlice('function norm(', '\nconst FRZ_CHAMPS');
const headerIdxBlock = extractSlice('function buildHeaderIndex(', '\nconst yieldToEventLoop');
const mvtBlock = extractSlice('interface FrigoMouvementEntry', '\nasync function loadFrigosPayload');

const frzChampsMatch = serverTs.match(/const FRZ_CHAMPS:[\s\S]*?\n\};/);
assert.ok(frzChampsMatch, 'FRZ_CHAMPS not found');

const combinedTs = `
const readJsonFile = (_p, f) => f;
const PERMISSIONS_FILE = 'perms.json';
const MANAGERS_FILE = 'mgrs.json';
const PASSWORDS_FILE = 'pwds.json';
const yieldToEventLoop = async () => {};
${normBlock}
${frzChampsMatch[0]}
${headerIdxBlock}
${rbacBlock}
${mvtBlock}
export {
  XLSX_READ_OPTS,
  buildAuthUser,
  isRecordAuthorizedForUser,
  parseFrigoMouvementDate,
  parseFrigosMouvementsRows,
  isFrigoSerialAuthorizedForUser
};
`;

const stripped = module.stripTypeScriptTypes(combinedTs, { mode: 'strip' });
const mod = await import(`data:text/javascript;base64,${Buffer.from(stripped, 'utf8').toString('base64')}`);

test('parseFrigoMouvementDate handles Excel numeric dates with and without time fraction', () => {
  // 2025-01-13 exact midnight (Excel serial 45670)
  const noTime = mod.parseFrigoMouvementDate(45670);
  assert.equal(noTime.date, '2025-01-13');
  assert.equal(noTime.heure, undefined);
  assert.equal(noTime.sortTs, Date.UTC(2025, 0, 13, 0, 0, 0));

  // 2025-05-17 14:30 (Excel serial 45794 + 14.5/24)
  const withTime = mod.parseFrigoMouvementDate(45794 + 14.5 / 24);
  assert.equal(withTime.date, '2025-05-17');
  assert.equal(withTime.heure, '14:30');
  assert.equal(withTime.sortTs, Date.UTC(2025, 4, 17, 14, 30, 0));

  // Same minute different seconds preserve ordering in sortTs
  const s10 = mod.parseFrigoMouvementDate(45794 + (9 * 3600 + 5 * 60 + 10) / 86400);
  const s45 = mod.parseFrigoMouvementDate(45794 + (9 * 3600 + 5 * 60 + 45) / 86400);
  assert.equal(s10.date, '2025-05-17');
  assert.equal(s10.heure, '09:05');
  assert.equal(s45.heure, '09:05');
  assert.ok(s45.sortTs > s10.sortTs);

  // String dates with and without time
  const strWithTime = mod.parseFrigoMouvementDate('17/05/2025 08:15');
  assert.equal(strWithTime.date, '2025-05-17');
  assert.equal(strWithTime.heure, '08:15');
  assert.equal(strWithTime.sortTs, Date.UTC(2025, 4, 17, 8, 15, 0));

  const strDateOnly = mod.parseFrigoMouvementDate('2025-05-17');
  assert.equal(strDateOnly.date, '2025-05-17');
  assert.equal(strDateOnly.heure, undefined);

  const empty = mod.parseFrigoMouvementDate('');
  assert.equal(empty.date, '');
  assert.equal(empty.sortTs, 0);
});

test('parseFrigosMouvementsRows sorts same-day movements newest-first and omits sortTs from output', async () => {
  const rows = [
    ['DATE_MVT', 'SERIALNUMBER', 'CODE_CLIENT', 'NOM_CLIENT'],
    // Same day (2025-05-17) in scrambled order
    [45794 + (8 * 60 + 15) / 1440, '20182238', '00320000062', 'CLIENT MATIN'],
    [45794, ' 20182238 ', '320000062,00', 'CLIENT MINUIT'],
    [45794 + (16 * 60 + 45) / 1440, '20182238', '320000099', 'CLIENT SOIR'],
    [45794 + 12 / 24, '20182238', '320000077', 'CLIENT MIDI'],
    // Earlier and later dates for same serial
    [45344, '20182238', '11060', 'CLIENT ANCIEN'], // 2024-02-22
    [46188, '20182238', '121000156', 'CLIENT RECENT'], // 2026-06-15
    // Different serial & invalid empty serial row
    [45670, '1005', '265000097', 'CLIENT A'],
    [45670, '', '999999', 'IGNORED']
  ];

  const { bySerial, total } = await mod.parseFrigosMouvementsRows(rows);
  assert.equal(total, 7);
  assert.equal(Object.keys(bySerial).length, 2);

  const list = bySerial['20182238'];
  assert.equal(list.length, 6);
  assert.deepEqual(
    list.map((m) => ({ date: m.date, heure: m.heure ?? null, codeClient: m.codeClient, nomClient: m.nomClient })),
    [
      { date: '2026-06-15', heure: null, codeClient: '121000156', nomClient: 'CLIENT RECENT' },
      { date: '2025-05-17', heure: '16:45', codeClient: '320000099', nomClient: 'CLIENT SOIR' },
      { date: '2025-05-17', heure: '12:00', codeClient: '320000077', nomClient: 'CLIENT MIDI' },
      { date: '2025-05-17', heure: '08:15', codeClient: '320000062', nomClient: 'CLIENT MATIN' },
      { date: '2025-05-17', heure: null, codeClient: '320000062', nomClient: 'CLIENT MINUIT' },
      { date: '2024-02-22', heure: null, codeClient: '11060', nomClient: 'CLIENT ANCIEN' }
    ]
  );

  for (const item of list) {
    assert.equal('sortTs' in item, false, 'sortTs must not be stored in final payload');
    assert.equal(item.serial, '20182238');
  }
});

test('isFrigoSerialAuthorizedForUser enforces RBAC per serial', () => {
  const frigos = [
    { serial: 'FRZ-JOUINI-SAIF', chefZone: 'JOUINI MOHAMED', superviseur: 'SAIF AYARI', nomRep: 'SAIF AYARI' },
    { serial: 'FRZ-JOUINI-AUTRE', chefZone: 'JOUINI MOHAMED', superviseur: 'AUTRE SUP', nomRep: 'AUTRE SUP' },
    { serial: 'FRZ-BOUK-1', chefZone: 'BOUKOTTAYA TAREK', superviseur: 'SUP BOUK', nomRep: 'SUP BOUK' }
  ];

  const admin = mod.buildAuthUser('yosra.dallegi@vilavi.tn');
  const globalMgr = mod.buildAuthUser('sofiene.gafsi@vilavi.tn');
  const cdzJouini = mod.buildAuthUser('mohamed.jouini@vilavi.tn');
  const supSaif = mod.buildAuthUser('seif.ayari@vilavi.tn');

  // Admin & GlobalManager see any serial (including historical serials absent from FREEZER_LISTING)
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-BOUK-1', frigos, admin), true);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('INCONNU-999', frigos, admin), true);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-BOUK-1', frigos, globalMgr), true);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('INCONNU-999', frigos, globalMgr), true);

  // CDZ sees only frigos in his zone and never unknown serials
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-JOUINI-SAIF', frigos, cdzJouini), true);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-JOUINI-AUTRE', frigos, cdzJouini), true);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-BOUK-1', frigos, cdzJouini), false);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('INCONNU-999', frigos, cdzJouini), false);

  // SUP sees strictly his own frigos, not other supervisors in same zone
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-JOUINI-SAIF', frigos, supSaif), true);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-JOUINI-AUTRE', frigos, supSaif), false);
  assert.equal(mod.isFrigoSerialAuthorizedForUser('FRZ-BOUK-1', frigos, supSaif), false);
});

test('server.ts and compiled server.js expose DATA_DIR env config, CONFIG_DRIVE IDs, and /api/frigos/mouvements', () => {
  for (const src of [serverTs, serverJs]) {
    assert.ok(src.includes("process.env.DATA_DIR || path.join(__dirname, 'data')"), 'DATA_DIR env fallback missing');
    assert.ok(src.includes("FRIGOS_MOUVEMENTS_FILE_ID: '1Cb8MOtP1-q1iOHMr2k-OB_uBtxumUrcU'"), 'FRIGOS_MOUVEMENTS_FILE_ID missing');
    assert.ok(src.includes("FRIGOS_MOUVEMENTS_SHEET: 'FREEZER_LIV'"), 'FRIGOS_MOUVEMENTS_SHEET missing');
    assert.ok(src.includes("frigos_mouvements_cache.xlsx"), 'FRIGOS_MOUVEMENTS_CACHE_XLSX missing');
    assert.ok(src.includes("app.get('/api/frigos/mouvements'"), 'GET /api/frigos/mouvements endpoint missing');
  }
});
