import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import module from 'node:module';
import path from 'node:path';

const serverTs = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'server.ts'), 'utf8');

function extractServerCode(startMarker, endMarker) {
  const start = serverTs.indexOf(startMarker);
  const end = serverTs.indexOf(endMarker, start);
  assert.ok(start !== -1 && end > start, `Markers not found: ${startMarker} -> ${endMarker}`);
  return module.stripTypeScriptTypes(serverTs.slice(start, end), { mode: 'strip' });
}

// Extract pure helper functions from server.ts
const forbiddenCode = extractServerCode('function hasForbiddenKeys(', '\n// =======');
const normalizeCode = extractServerCode('function norm(', '\nconst FRZ_CHAMPS');
const csvCode = extractServerCode('function parseCsvMatrix(', '\nlet xlsxParseQueue');
const cryptoHelpersCode = extractServerCode('function signHmac(', '\nfunction getAuthenticatedUserFromRequest');
const etagHelpersCode = extractServerCode('function buildScopedEtag(', '\nfunction sendSyncPayloadWithETag');

const runtimeFactory = new Function(
  'crypto',
  'SESSION_SECRET',
  'SESSION_TTL_MS',
  'MAGIC_TOKEN_TTL_MS',
  'getUserTokenVersion',
  'isMagicNonceConsumed',
  `
  const SESSION_COOKIE_NAME = 'eskiflow_session';
  const isKnownUser = () => true;
  const buildAuthUser = (email) => ({ email });
  ${forbiddenCode}
  ${normalizeCode}
  ${csvCode}
  ${cryptoHelpersCode}
  ${etagHelpersCode}
  return {
    hasForbiddenKeys,
    cleCode,
    isoDate,
    num,
    parseCsvMatrix,
    createSessionToken,
    verifySessionTokenWithMeta,
    verifySessionToken,
    createGoogleOAuthTxToken,
    verifyGoogleOAuthTxToken,
    isAllowedGoogleWorkspaceEmail,
    createMagicToken,
    verifyMagicToken,
    hashPasswordScrypt,
    verifyScryptHash,
    buildScopedEtag,
    isIfNoneMatchHit
  };
  `
);

let currentVersion = 1;
const consumedNonces = new Set();

const srv = runtimeFactory(
  crypto,
  'test-secret-key-at-least-32-chars-long',
  60_000,
  60_000,
  () => currentVersion,
  (nonce) => consumedNonces.has(nonce)
);

test('hasForbiddenKeys rejects prototype pollution payloads', () => {
  assert.equal(srv.hasForbiddenKeys({ a: 1, b: { ok: true } }), false);
  assert.equal(srv.hasForbiddenKeys(JSON.parse('{"__proto__": {"admin": true}}')), true);
  assert.equal(srv.hasForbiddenKeys({ nested: [{ constructor: {} }] }), true);
});

test('cleCode, isoDate, and parseCsvMatrix normalize heterogeneous Excel/CSV data', () => {
  assert.equal(srv.cleCode('000425'), '425');
  assert.equal(srv.cleCode('425,00'), '425');
  assert.equal(srv.isoDate('11/12/2026'), '2026-12-11');
  assert.equal(srv.isoDate('2026-02-30'), '');
  assert.deepEqual(
    srv.parseCsvMatrix('\uFEFFid,nom\r\n1,"Client, ""VIP"""\r\n'),
    [['id', 'nom'], ['1', 'Client, "VIP"']]
  );
  assert.deepEqual(
    srv.parseCsvMatrix('a;b\n1;2\n'),
    [['a', 'b'], ['1', '2']]
  );
});

test('scrypt password hashing verifies valid passwords and rejects tampering', () => {
  const hash = srv.hashPasswordScrypt('MonMotDePasse2026!');
  assert.ok(hash.startsWith('scrypt:'));
  assert.equal(srv.verifyScryptHash('MonMotDePasse2026!', hash), true);
  assert.equal(srv.verifyScryptHash('MauvaisPass', hash), false);
});

test('session & magic tokens enforce HMAC signature, tokenVersion revocation, and single-use nonce', () => {
  currentVersion = 1;
  consumedNonces.clear();

  const sessionTok = srv.createSessionToken('Yosra.Dallegi@vilavi.tn');
  assert.deepEqual(srv.verifySessionToken(sessionTok), { email: 'yosra.dallegi@vilavi.tn' });

  // Tampering fails HMAC
  const parts = sessionTok.split('.');
  assert.equal(srv.verifySessionToken(`${parts[0]}.tampered`), null);

  // Magic token works once, fails after nonce consumption
  const magicTok = srv.createMagicToken('sofiene.gafsi@vilavi.tn');
  const verifiedMagic = srv.verifyMagicToken(magicTok);
  assert.equal(verifiedMagic?.email, 'sofiene.gafsi@vilavi.tn');
  consumedNonces.add(verifiedMagic.nonce);
  assert.equal(srv.verifyMagicToken(magicTok), null);

  // Bumping tokenVersion invalidates existing sessions immediately
  currentVersion = 2;
  assert.equal(srv.verifySessionToken(sessionTok), null);
  const freshSession = srv.createSessionToken('Yosra.Dallegi@vilavi.tn');
  assert.deepEqual(srv.verifySessionToken(freshSession), { email: 'yosra.dallegi@vilavi.tn' });
});

test('buildScopedEtag and isIfNoneMatchHit isolate users and handle strong/weak ETags', () => {
  const userA = {
    email: 'yosra.dallegi@vilavi.tn',
    role: 'ADMIN',
    isGlobalManager: true,
    allowedModules: ['pOverview', 'pFrigos', 'pVisites', 'pInventaire']
  };
  const userB = {
    email: 'mohamed.jouini@vilavi.tn',
    role: 'CDZ',
    isGlobalManager: false,
    allowedModules: ['pOverview', 'pFrigos']
  };

  const etagA = srv.buildScopedEtag('hash123', userA, 'live');
  const etagB = srv.buildScopedEtag('hash123', userB, 'live');
  assert.ok(etagA.startsWith('"') && etagA.endsWith('"'));
  assert.notEqual(etagA, etagB);
  assert.notEqual(etagA, srv.buildScopedEtag('hash123', userA, 'warm'));

  assert.equal(srv.isIfNoneMatchHit({ headers: { 'if-none-match': etagA } }, etagA), true);
  assert.equal(srv.isIfNoneMatchHit({ headers: { 'if-none-match': `W/${etagA}` } }, etagA), true);
  assert.equal(srv.isIfNoneMatchHit({ headers: { 'if-none-match': `"other", ${etagA}` } }, etagA), true);
  assert.equal(srv.isIfNoneMatchHit({ headers: { 'if-none-match': etagB } }, etagA), false);
  assert.equal(srv.isIfNoneMatchHit({ headers: {} }, etagA), false);
});

test('Google OAuth PKCE tx token and workspace email allowlist validate integrity and restrict domain', () => {
  const tx = srv.createGoogleOAuthTxToken('state-abc-123', 'verifier-xyz-456');
  assert.deepEqual(srv.verifyGoogleOAuthTxToken(tx), {
    state: 'state-abc-123',
    codeVerifier: 'verifier-xyz-456'
  });

  const [payloadPart] = tx.split('.');
  assert.equal(srv.verifyGoogleOAuthTxToken(`${payloadPart}.tampered`), null);
  assert.equal(srv.verifyGoogleOAuthTxToken('malformed'), null);

  const googleSess = srv.createSessionToken('Yosra.Dallegi@vilavi.tn', 'google');
  assert.deepEqual(srv.verifySessionTokenWithMeta(googleSess), {
    email: 'yosra.dallegi@vilavi.tn',
    authMethod: 'google'
  });
  assert.deepEqual(srv.verifySessionToken(googleSess), { email: 'yosra.dallegi@vilavi.tn' });

  const checkKnown = (em) => em === 'mohamed.jouini@vilavi.tn';
  assert.equal(srv.isAllowedGoogleWorkspaceEmail('Mohamed.Jouini@vilavi.tn', checkKnown), true);
  assert.equal(srv.isAllowedGoogleWorkspaceEmail('intrus@vilavi.tn', checkKnown), false);
  assert.equal(srv.isAllowedGoogleWorkspaceEmail('user@gmail.com', () => true), false);
});
