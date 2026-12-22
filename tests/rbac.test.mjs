import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';

const serverTs = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'server.ts'), 'utf8');

const start = serverTs.indexOf('const ADMIN_EMAILS = new Set([');
const end = serverTs.indexOf('\n// =========================================================================\n// SESSION SECRET', start);
assert.ok(start !== -1 && end > start, 'RBAC block not found in server.ts');

const rbacTs = serverTs.slice(start, end)
  .replace(/const ADMIN_EMAILS/, 'export const ADMIN_EMAILS')
  .replace(/const CONFIDENTIEL_VISITE_EMAILS/, 'export const CONFIDENTIEL_VISITE_EMAILS')
  .replace(/function isKnownUser\(/, 'export function isKnownUser(')
  .replace(/function buildAuthUser\(/, 'export function buildAuthUser(')
  .replace(/function isRecordAuthorizedForUser\(/, 'export function isRecordAuthorizedForUser(');

const normStart = serverTs.indexOf('function isRecordAuthorizedForUser') === -1 ? -1 : serverTs.indexOf('const norm =');
const authBlock = serverTs.slice(serverTs.indexOf('type ModuleKey ='), end);
const stripped = module.stripTypeScriptTypes(
  `const readJsonFile = (_p, f) => f;
   const PERMISSIONS_FILE = 'perms.json';
   const MANAGERS_FILE = 'mgrs.json';
   const PASSWORDS_FILE = 'pwds.json';
   const norm = (h) => String(h == null ? '' : h).normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').trim().toLowerCase().replace(/[\\s.,\\-/\\\\]+/g, '_').replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '');
   ` + authBlock + '\n' +
  'export { ADMIN_EMAILS, CONFIDENTIEL_VISITE_EMAILS, isKnownUser, buildAuthUser, isRecordAuthorizedForUser };',
  { mode: 'strip' }
);

const rbac = await import(`data:text/javascript;base64,${Buffer.from(stripped, 'utf8').toString('base64')}`);

test('Visites Confidentielles is strictly restricted to authorized executives', () => {
  const yosra = rbac.buildAuthUser('yosra.dallegi@vilavi.tn');
  const sofiene = rbac.buildAuthUser('sofiene.gafsi@vilavi.tn');
  const adnen = rbac.buildAuthUser('adnen.belhadjyahia@vilavi.tn');
  const oubaied = rbac.buildAuthUser('oubaiedallah.woissoissi@vilavi.tn');
  const rafik = rbac.buildAuthUser('rafik.khefifi@vilavi.tn');
  const cdz = rbac.buildAuthUser('mohamed.jouini@vilavi.tn');

  assert.equal(yosra.isAdmin, true);
  assert.equal(yosra.canAccessVisites, true);
  assert.equal(sofiene.canAccessVisites, true);
  assert.equal(adnen.isAdmin, false);
  assert.equal(adnen.isGlobalManager, true);
  assert.equal(adnen.canAccessVisites, true);
  assert.equal(adnen.allowedModules.includes('pVisites'), true);
  assert.equal(oubaied.canAccessVisites, true);
  assert.equal(rafik.canAccessVisites, false);
  assert.equal(cdz.canAccessVisites, false);
  assert.equal(cdz.allowedModules.includes('pVisites'), false);
});

test('Supervisor (SUP) is strictly isolated to own records and never sees whole chefZone', () => {
  const sup = rbac.buildAuthUser('seif.ayari@vilavi.tn');
  assert.equal(sup.isAdmin, false);
  assert.equal(sup.isGlobalManager, false);

  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'JOUINI MOHAMED', superviseur: 'SAIF AYARI' }, sup),
    true
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'JOUINI MOHAMED', superviseur: 'AUTRE SUPERVISEUR' }, sup),
    false
  );
});

test('Unknown users are rejected by isKnownUser', () => {
  assert.equal(rbac.isKnownUser('intrus@gmail.com'), false);
  assert.equal(rbac.isKnownUser(''), false);
  assert.equal(rbac.isKnownUser('mohamed.jouini@vilavi.tn'), true);
});

test('ahmed.trabelsi is strictly isolated from CHOKRI ZGHIDI (PRV01) and vice versa', () => {
  const ahmed = rbac.buildAuthUser('ahmed.trabelsi@vilavi.tn');
  const chokri = rbac.buildAuthUser('chokri.zghidi@vilavi.tn');

  assert.equal(ahmed.isAdmin, false);
  assert.equal(ahmed.isGlobalManager, false);
  assert.equal(chokri.isAdmin, false);

  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'MOURAD HASNAOUI', superviseur: 'ZGHIDI CHOKRI' }, ahmed),
    false
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'MOURAD HASNAOUI', superviseur: 'CHOKRI ZGHIDI' }, ahmed),
    false
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'MOURAD HASNAOUI', superviseur: 'AHMED TRABELSI' }, ahmed),
    true
  );

  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'MOURAD HASNAOUI', superviseur: 'ZGHIDI CHOKRI' }, chokri),
    true
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'MOURAD HASNAOUI', superviseur: 'CHOKRI ZGHIDI' }, chokri),
    true
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'MOURAD HASNAOUI', superviseur: 'AHMED TRABELSI' }, chokri),
    false
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'JOUINI MOHAMED', superviseur: 'SLIM OUERGHEMMI' }, ahmed),
    false
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'JOUINI MOHAMED', superviseur: 'PRV01' }, ahmed),
    false
  );
  assert.equal(
    rbac.isRecordAuthorizedForUser({ chefZone: 'JOUINI MOHAMED', superviseur: 'PRV04' }, ahmed),
    false
  );
});

test('Google SSO sessions skip forced initial password change while preserving password fallback check', () => {
  const googleSup = rbac.buildAuthUser('seif.ayari@vilavi.tn', 'google');
  const pwdSup = rbac.buildAuthUser('seif.ayari@vilavi.tn', 'password');
  assert.equal(googleSup.authMethod, 'google');
  assert.equal(googleSup.mustChangePassword, false);
  assert.equal(pwdSup.authMethod, 'password');
  assert.equal(pwdSup.mustChangePassword, true);
});
