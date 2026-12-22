import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import * as XLSX from 'xlsx';
import crypto from 'crypto';
import zlib from 'zlib';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env.local first (higher precedence), then .env
const envLocalPath = path.resolve(__dirname, '.env.local');
const envPath = path.resolve(__dirname, '.env');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath });
}
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Google Drive File IDs
const CONFIG_DRIVE = {
  FRIGOS_FILE_ID: '1L8O1npeycGhvF-Rohc3dK67FbQMoV9oh',
  FRIGOS_SHEET: 'FREEZER_LISTING',
  FRIGOS_MOUVEMENTS_FILE_ID: '1Cb8MOtP1-q1iOHMr2k-OB_uBtxumUrcU',
  FRIGOS_MOUVEMENTS_SHEET: 'FREEZER_LIV',
  FRIGOS_INVENTAIRE_FILE_ID: '1v8PH9H7-huFoYPdh_ixuT8GGqyxKY1N1ob_S0hNI4NQ',
  FRIGOS_INVENTAIRE_SHEET: 'Inventaire FRZ',
  FRIGOS_INVENTAIRE_GID: '0',
  CLIENTS_FILE_ID: '14g_5J2EDKs48CUGGdvHGPOhnuRhmx2mw',
  TASKS_FILE_ID: process.env.TASKS_FILE_ID || '1VwA9HBrPxmdgarXdBIHEmivx1JgYfvQ3vzpEqZYCexE',
  TASKS_GID: '2091396533',
  VISITES_FILE_ID: '1VwA9HBrPxmdgarXdBIHEmivx1JgYfvQ3vzpEqZYCexE',
  VISITES_GID: '1430902183',
  REALISATION_FILE_ID: '1l4kAb0Ef-JCfr8dRIPSVYkEaa2S8Gsh3'
};

const DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;

function isValidDriveId(value: unknown): value is string {
  return typeof value === 'string' && DRIVE_ID_REGEX.test(value.trim());
}

// =========================================================================
// DIRECTORIES & FILE PATHS
// =========================================================================
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const SERVER_DATA_DIR = path.resolve(__dirname, 'server_data');
const DRIVE_CACHE_DIR = path.resolve(DATA_DIR, 'drive_cache');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(SERVER_DATA_DIR)) {
  fs.mkdirSync(SERVER_DATA_DIR, { recursive: true });
}
if (!fs.existsSync(DRIVE_CACHE_DIR)) {
  fs.mkdirSync(DRIVE_CACHE_DIR, { recursive: true });
}

const PASSWORDS_FILE = path.resolve(DATA_DIR, 'passwords.json');
const PERMISSIONS_FILE = path.resolve(DATA_DIR, 'cdz_permissions.json');
const REPO_PERMISSIONS_FILE = path.resolve(__dirname, 'data', 'cdz_permissions.json');
const MANAGERS_FILE = path.resolve(DATA_DIR, 'managers.json');
const TASKS_FILE = path.resolve(DATA_DIR, 'tasks.json');
const CONFIG_FILE = path.resolve(DATA_DIR, 'config.json');
const SYNC_STATUS_FILE = path.resolve(DATA_DIR, 'sync_status.json');
const TOKEN_VERSIONS_FILE = path.resolve(DATA_DIR, 'token_versions.json');
const USED_NONCES_FILE = path.resolve(DATA_DIR, 'used_magic_nonces.json');
const SESSION_SECRET_FILE = path.resolve(DATA_DIR, 'session_secret.txt');
const SYNC_EXCEL_FILE = path.resolve(DATA_DIR, 'journal_synchro_eskiflow.xlsx');

const CLIENTS_CACHE_XLSX = path.resolve(DRIVE_CACHE_DIR, 'clients_base_cache.xlsx');
const TASKS_CACHE_CSV = path.resolve(DRIVE_CACHE_DIR, 'eskiflow_taches.csv');
const FRIGOS_CACHE_XLSX = path.resolve(DRIVE_CACHE_DIR, 'frigos_cache.xlsx');
const FRIGOS_MOUVEMENTS_CACHE_XLSX = path.resolve(DRIVE_CACHE_DIR, 'frigos_mouvements_cache.xlsx');
const FRIGOS_INVENTAIRE_CACHE_XLSX = path.resolve(DRIVE_CACHE_DIR, 'frigos_inventaire_cache.xlsx');
const FRIGOS_INVENTAIRE_CACHE_CSV = path.resolve(DRIVE_CACHE_DIR, 'frigos_inventaire_cache.csv');
const VISITES_CACHE_CSV = path.resolve(DRIVE_CACHE_DIR, 'visites_cache.csv');
const VISITES_SAMPLE_XLSX = path.resolve(SERVER_DATA_DIR, 'visite_client_sample.xlsx');

function readDriveCacheFile(primaryPath: string): Buffer | null {
  if (fs.existsSync(primaryPath)) {
    try {
      return fs.readFileSync(primaryPath);
    } catch {}
  }
  const seedPath = path.resolve(SERVER_DATA_DIR, path.basename(primaryPath));
  if (seedPath !== primaryPath && fs.existsSync(seedPath)) {
    try {
      return fs.readFileSync(seedPath);
    } catch {}
  }
  return null;
}

// =========================================================================
// ATOMIC FILE I/O & PER-FILE ASYNC MUTEX QUEUE
// =========================================================================
const fileQueues = new Map<string, Promise<unknown>>();

function withFileLock<T>(filePath: string, fn: () => Promise<T> | T): Promise<T> {
  const key = path.resolve(filePath);
  const prev = fileQueues.get(key) || Promise.resolve();
  const next = prev.then(() => fn(), () => fn());
  const settled = next.catch(() => undefined);
  fileQueues.set(key, settled);
  return next.finally(() => {
    if (fileQueues.get(key) === settled) {
      fileQueues.delete(key);
    }
  });
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    }
  } catch (e) {
    console.warn(`Erreur lecture ${filePath}:`, e);
  }
  return fallback;
}

function writeFileAtomic(filePath: string, content: string | Buffer): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    if (typeof content === 'string') {
      fs.writeFileSync(tmpPath, content, 'utf-8');
    } else {
      fs.writeFileSync(tmpPath, content);
    }
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

function writeJsonFileAtomic(filePath: string, data: unknown): void {
  try {
    writeFileAtomic(filePath, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error(`Erreur écriture atomique ${filePath}:`, e);
    throw e;
  }
}

function hasForbiddenKeys(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeys(item));
  }
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      if (hasForbiddenKeys((value as Record<string, unknown>)[key])) {
        return true;
      }
    }
  }
  return false;
}

// =========================================================================
// USERS, HIERARCHY & RBAC DEFINITIONS (SELF-CONTAINED)
// =========================================================================
type ModuleKey = 'pOverview' | 'pFrigos' | 'pVisites' | 'pInventaire';

interface AuthUser {
  email: string;
  nom: string;
  role: string;
  isAdmin: boolean;
  isGlobalManager: boolean;
  canAccessVisites: boolean;
  canAccessInventaire?: boolean;
  allowedModules: ModuleKey[];
  mustChangePassword?: boolean;
  authMethod?: 'google' | 'password';
}

interface ManagerUser {
  email: string;
  nom: string;
  role: string;
}

interface CdzPermissions {
  allowedModules: ModuleKey[];
  allowedTeamEmails: string[];
  isGlobalManager?: boolean;
  nom?: string;
  role?: string;
}

interface CdzProfile {
  email: string;
  name: string;
  aliases: string[];
  teamEmails: string[];
  supervisors: string[];
}

interface SupervisorProfile {
  email: string;
  nom: string;
  cdzEmail: string;
  cdzName: string;
  nomVariants: string[];
  codesPrv?: string[];
}

const ADMIN_EMAILS = new Set([
  'yosra.dallegi@vilavi.tn',
  'yosra.dallgi@vilavi.tn'
]);

const CONFIDENTIEL_VISITE_EMAILS = [
  'yosra.dallegi@vilavi.tn',
  'yosra.dallgi@vilavi.tn',
  'oubaiedallah.woissoissi@vilavi.tn',
  'sofiene.gafsi@vilavi.tn',
  'adnen.belhadjyahia@vilavi.tn'
];

// Directeurs ayant accès par défaut à l'Inventaire Frigos
const INVENTAIRE_DIRECTEUR_EMAILS = new Set([
  'yosra.dallegi@vilavi.tn',
  'yosra.dallgi@vilavi.tn',
  'sofiene.gafsi@vilavi.tn',
  'adnen.belhadjyahia@vilavi.tn',
  'oubaiedallah.woissoissi@vilavi.tn'
]);

// Comptes Service Logistique & coordination autorisés par défaut sur l'Inventaire Frigos
const INVENTAIRE_LOGISTIQUE_EMAILS = new Set([
  'bechir.h@vilavi.tn',
  'tawef.khlifi@vilavi.tn',
  'zaineb.zarrouki@vilavi.tn'
]);

const DEFAULT_MANAGERS: ManagerUser[] = [
  { email: 'yosra.dallegi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction Commerciale' },
  { email: 'yosra.dallgi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction Commerciale' },
  { email: 'oubaiedallah.woissoissi@vilavi.tn', nom: 'Oubaiedallah Woissoissi', role: 'Manager Commercial' },
  { email: 'sofiene.gafsi@vilavi.tn', nom: 'Sofiene Gafsi', role: 'Direction Générale' },
  { email: 'adnen.belhadjyahia@vilavi.tn', nom: 'Adnen Belhadj Yahia', role: 'Direction Générale' },
  { email: 'rafik.khefifi@vilavi.tn', nom: 'Rafik Khefifi', role: 'Manager Opérations' }
];

const CDZ_LIST: CdzProfile[] = [
  {
    email: 'mohamed.jouini@vilavi.tn',
    name: 'JOUINI MOHAMED',
    aliases: ['JOUINI MOHAMED', 'MOHAMED JOUINI'],
    teamEmails: [
      'mohamed.jouini@vilavi.tn',
      'ahmed.trabelsi@vilavi.tn',
      'dhia.manai@vilavi.tn',
      'aymen.amdouni@vilavi.tn',
      'seif.ayari@vilavi.tn',
      'issam.saidi@vilavi.tn',
      'chokri.zghidi@vilavi.tn',
      'sami.mezzi@vilavi.tn'
    ],
    supervisors: ['AHMED TRABELSI', 'AMDOUNI AYMEN', 'SAIF AYARI', 'ISSAM SAIDI_BIS', 'ZGHIDI CHOKRI', 'MEZZI SAMI']
  },
  {
    email: 'mourad.hasnaoui@vilavi.tn',
    name: 'MOURAD HASNAOUI',
    aliases: ['MOURAD HASNAOUI', 'HASNAOUI MOURAD'],
    teamEmails: [
      'mourad.hasnaoui@vilavi.tn',
      'issam.saidi@vilavi.tn',
      'chokri.zghidi@vilavi.tn',
      'sami.mezzi@vilavi.tn'
    ],
    supervisors: ['ISSAM SAIDI', 'ZGHIDI CHOKRI_BIS', 'MEZZI SAMI_BIS', 'MOURAD HASNAOUI']
  },
  {
    email: 'fahmi.soudani@vilavi.tn',
    name: 'SOUDANI FAHMI',
    aliases: ['SOUDANI FAHMI', 'FAHMI SOUDANI'],
    teamEmails: [
      'fahmi.soudani@vilavi.tn',
      'seif.ayari@vilavi.tn',
      'wajdi.kalaii@vilavi.tn',
      'ahmed.trabelsi@vilavi.tn'
    ],
    supervisors: ['SAIF AYARI_BIS', 'WAJDI KALAII', 'AHMED TRABELSI_BIS', 'SOUDANI FAHMI']
  },
  {
    email: 'tarak.boukottaya@vilavi.tn',
    name: 'BOUKOTTAYA TAREK',
    aliases: [
      'BOUKOTTAYA TAREK', 'TAREK BOUKOTTAYA', 'TARAK BOUKATAYA', 'BOUKATAYA TARAK',
      'TARAK BOUKOTTAYA', 'BOUKOTTAYA TARAK', 'BOUKATAYA', 'BOUKOTTAYA',
      'TARAK BOUKOTAYA', 'BOUKOTAYA TARAK'
    ],
    teamEmails: ['tarak.boukottaya@vilavi.tn', 'wajih.arwa@vilavi.tn', 'omar.hrichi@vilavi.tn'],
    supervisors: [
      'ARWA WAJIH', 'WAJIH ARWA', 'HRICHI OMAR', 'OMAR HRICHI',
      'BOUKOTTAYA TAREK', 'TARAK BOUKATAYA', 'TARAK BOUKOTTAYA',
      'wajih.arwa@vilavi.tn', 'omar.hrichi@vilavi.tn', 'tarak.boukottaya@vilavi.tn'
    ]
  },
  {
    email: 'sami.ez@vilavi.tn',
    name: 'EZZAR SAMI',
    aliases: ['EZZAR SAMI', 'SAMI EZZAR'],
    teamEmails: [
      'sami.ez@vilavi.tn', 'maher.ayeb@vilavi.tn', 'ahmed.amara@vilavi.tn',
      'hamza.miled@vilavi.tn', 'omar.hrichi@vilavi.tn'
    ],
    supervisors: ['MAHER AYEB', 'AMARA MOHAMED AHMED', 'MILED HAMZA', 'HRICHI OMAR_BIS', 'EZZAR SAMI']
  },
  {
    email: 'debeghi.lotfi@vilavi.tn',
    name: 'DABEGHI LOTFI',
    aliases: ['DABEGHI LOTFI', 'Dabeghi lotfi', 'LOTFI DEBEGHI', 'debeghi lotfi', 'LOTFI DABEGHI'],
    teamEmails: ['debeghi.lotfi@vilavi.tn', 'mohamed.rebah@vilavi.tn', 'maher.benmansour@vilavi.tn'],
    supervisors: ['REBAH MOHAMED', 'MAHER BEN MANSOUR', 'BEN MANSOUR MAHER', 'DABEGHI LOTFI', 'LOTFI DEBEGHI']
  },
  {
    email: 'abdelmajid.chouchene@vilavi.tn',
    name: 'CHOUCHENE ABDELMAJID',
    aliases: ['CHOUCHENE ABDELMAJID', 'ABDELMAJID CHOUCHENE'],
    teamEmails: [
      'abdelmajid.chouchene@vilavi.tn', 'anis.kouki@vilavi.tn',
      'aymen.amdouni@vilavi.tn', 'wajih.arwa@vilavi.tn'
    ],
    supervisors: ['KOUKI ANIS', 'AMDOUNI AYMEN_BIS', 'ARWA WAJIH_BIS', 'CHOUCHENE ABDELMAJID']
  }
];

const SUPERVISOR_PROFILES: SupervisorProfile[] = [
  {
    email: 'ahmed.trabelsi@vilavi.tn',
    nom: 'AHMED TRABELSI',
    cdzEmail: 'mohamed.jouini@vilavi.tn',
    cdzName: 'JOUINI MOHAMED',
    nomVariants: ['AHMED TRABELSI', 'TRABELSI AHMED', 'AHMED TRABELSI_BIS']
  },
  {
    email: 'aymen.amdouni@vilavi.tn',
    nom: 'AMDOUNI AYMEN',
    cdzEmail: 'mohamed.jouini@vilavi.tn',
    cdzName: 'JOUINI MOHAMED',
    nomVariants: ['AMDOUNI AYMEN', 'AYMEN AMDOUNI', 'AMDOUNI AYMEN_BIS']
  },
  {
    email: 'seif.ayari@vilavi.tn',
    nom: 'SAIF AYARI',
    cdzEmail: 'mohamed.jouini@vilavi.tn',
    cdzName: 'JOUINI MOHAMED',
    nomVariants: ['SAIF AYARI', 'SEIF AYARI', 'AYARI SEIF', 'SAIF AYARI_BIS']
  },
  {
    email: 'issam.saidi@vilavi.tn',
    nom: 'ISSAM SAIDI',
    cdzEmail: 'mourad.hasnaoui@vilavi.tn',
    cdzName: 'MOURAD HASNAOUI',
    nomVariants: ['ISSAM SAIDI', 'SAIDI ISSAM', 'ISSAM SAIDI_BIS'],
    codesPrv: ['PRV07']
  },
  {
    email: 'chokri.zghidi@vilavi.tn',
    nom: 'ZGHIDI CHOKRI',
    cdzEmail: 'mourad.hasnaoui@vilavi.tn',
    cdzName: 'MOURAD HASNAOUI',
    nomVariants: ['ZGHIDI CHOKRI', 'CHOKRI ZGHIDI', 'ZGHIDI CHOKRI_BIS']
  },
  {
    email: 'sami.mezzi@vilavi.tn',
    nom: 'MEZZI SAMI',
    cdzEmail: 'mourad.hasnaoui@vilavi.tn',
    cdzName: 'MOURAD HASNAOUI',
    nomVariants: ['MEZZI SAMI', 'SAMI MEZZI', 'MEZZI SAMI_BIS']
  },
  {
    email: 'wajdi.kalaii@vilavi.tn',
    nom: 'WAJDI KALAII',
    cdzEmail: 'fahmi.soudani@vilavi.tn',
    cdzName: 'SOUDANI FAHMI',
    nomVariants: ['WAJDI KALAII', 'KALAII WAJDI']
  },
  {
    email: 'wajih.arwa@vilavi.tn',
    nom: 'ARWA WAJIH',
    cdzEmail: 'tarak.boukottaya@vilavi.tn',
    cdzName: 'BOUKOTTAYA TAREK',
    nomVariants: ['ARWA WAJIH', 'WAJIH ARWA', 'ARWA WAJIH_BIS']
  },
  {
    email: 'omar.hrichi@vilavi.tn',
    nom: 'HRICHI OMAR',
    cdzEmail: 'tarak.boukottaya@vilavi.tn',
    cdzName: 'BOUKOTTAYA TAREK',
    nomVariants: ['HRICHI OMAR', 'OMAR HRICHI', 'HRICHI OMAR_BIS']
  },
  {
    email: 'maher.ayeb@vilavi.tn',
    nom: 'MAHER AYEB',
    cdzEmail: 'sami.ez@vilavi.tn',
    cdzName: 'EZZAR SAMI',
    nomVariants: ['MAHER AYEB', 'AYEB MAHER']
  },
  {
    email: 'ahmed.amara@vilavi.tn',
    nom: 'AMARA MOHAMED AHMED',
    cdzEmail: 'sami.ez@vilavi.tn',
    cdzName: 'EZZAR SAMI',
    nomVariants: ['AMARA MOHAMED AHMED', 'AHMED AMARA', 'AMARA AHMED']
  },
  {
    email: 'hamza.miled@vilavi.tn',
    nom: 'MILED HAMZA',
    cdzEmail: 'sami.ez@vilavi.tn',
    cdzName: 'EZZAR SAMI',
    nomVariants: ['MILED HAMZA', 'HAMZA MILED']
  },
  {
    email: 'mohamed.rebah@vilavi.tn',
    nom: 'REBAH MOHAMED',
    cdzEmail: 'debeghi.lotfi@vilavi.tn',
    cdzName: 'DABEGHI LOTFI',
    nomVariants: ['REBAH MOHAMED', 'MOHAMED REBAH']
  },
  {
    email: 'maher.benmansour@vilavi.tn',
    nom: 'BEN MANSOUR MAHER',
    cdzEmail: 'debeghi.lotfi@vilavi.tn',
    cdzName: 'DABEGHI LOTFI',
    nomVariants: ['BEN MANSOUR MAHER', 'MAHER BEN MANSOUR'],
    codesPrv: ['PRV13']
  },
  {
    email: 'anis.kouki@vilavi.tn',
    nom: 'KOUKI ANIS',
    cdzEmail: 'abdelmajid.chouchene@vilavi.tn',
    cdzName: 'CHOUCHENE ABDELMAJID',
    nomVariants: ['KOUKI ANIS', 'ANIS KOUKI']
  }
];

const ALL_COLLABORATORS: { email: string; nom: string; role: string }[] = [
  { email: 'mohamed.jouini@vilavi.tn', nom: 'JOUINI MOHAMED', role: 'CDZ' },
  { email: 'mourad.hasnaoui@vilavi.tn', nom: 'MOURAD HASNAOUI', role: 'CDZ' },
  { email: 'fahmi.soudani@vilavi.tn', nom: 'SOUDANI FAHMI', role: 'CDZ' },
  { email: 'tarak.boukottaya@vilavi.tn', nom: 'BOUKOTTAYA TAREK', role: 'CDZ' },
  { email: 'sami.ez@vilavi.tn', nom: 'EZZAR SAMI', role: 'CDZ' },
  { email: 'debeghi.lotfi@vilavi.tn', nom: 'DABEGHI LOTFI', role: 'CDZ' },
  { email: 'abdelmajid.chouchene@vilavi.tn', nom: 'CHOUCHENE ABDELMAJID', role: 'CDZ' },
  { email: 'ahmed.trabelsi@vilavi.tn', nom: 'AHMED TRABELSI', role: 'SUP' },
  { email: 'aymen.amdouni@vilavi.tn', nom: 'AMDOUNI AYMEN', role: 'SUP' },
  { email: 'seif.ayari@vilavi.tn', nom: 'SAIF AYARI', role: 'SUP' },
  { email: 'issam.saidi@vilavi.tn', nom: 'ISSAM SAIDI', role: 'SUP' },
  { email: 'chokri.zghidi@vilavi.tn', nom: 'ZGHIDI CHOKRI', role: 'SUP' },
  { email: 'sami.mezzi@vilavi.tn', nom: 'MEZZI SAMI', role: 'SUP' },
  { email: 'wajdi.kalaii@vilavi.tn', nom: 'WAJDI KALAII', role: 'SUP' },
  { email: 'wajih.arwa@vilavi.tn', nom: 'ARWA WAJIH', role: 'SUP' },
  { email: 'omar.hrichi@vilavi.tn', nom: 'HRICHI OMAR', role: 'SUP' },
  { email: 'maher.ayeb@vilavi.tn', nom: 'MAHER AYEB', role: 'SUP' },
  { email: 'ahmed.amara@vilavi.tn', nom: 'AMARA MOHAMED AHMED', role: 'SUP' },
  { email: 'hamza.miled@vilavi.tn', nom: 'MILED HAMZA', role: 'SUP' },
  { email: 'mohamed.rebah@vilavi.tn', nom: 'REBAH MOHAMED', role: 'SUP' },
  { email: 'maher.benmansour@vilavi.tn', nom: 'BEN MANSOUR MAHER (PRV13)', role: 'SUP' },
  { email: 'anis.kouki@vilavi.tn', nom: 'KOUKI ANIS', role: 'SUP' },
  { email: 'dhia.manai@vilavi.tn', nom: 'DHIA MANAI (PRV03)', role: 'PRV' },
  { email: 'yosra.dallegi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction' },
  { email: 'yosra.dallgi@vilavi.tn', nom: 'Yosra Dallegi', role: 'Direction' },
  { email: 'oubaiedallah.woissoissi@vilavi.tn', nom: 'Oubaiedallah Woissoissi', role: 'Direction' },
  { email: 'sofiene.gafsi@vilavi.tn', nom: 'Sofiene Gafsi', role: 'Direction' },
  { email: 'adnen.belhadjyahia@vilavi.tn', nom: 'Adnen Belhadj Yahia', role: 'Direction' },
  { email: 'rafik.khefifi@vilavi.tn', nom: 'Rafik Khefifi', role: 'Direction' },
  { email: 'zaineb.zarrouki@vilavi.tn', nom: 'Zaineb Zarrouki', role: 'Back-Office' },
  { email: 'bechir.h@vilavi.tn', nom: 'Bechir H', role: 'Service Logistique' },
  { email: 'tawef.khlifi@vilavi.tn', nom: 'Tawef Khlifi', role: 'Service Logistique' }
];

const SUPERVISOR_TO_CDZ: Record<string, { cdzEmail: string; cdzName: string }> = {};
for (const cdz of CDZ_LIST) {
  SUPERVISOR_TO_CDZ[cdz.email.toLowerCase()] = { cdzEmail: cdz.email, cdzName: cdz.name };
  SUPERVISOR_TO_CDZ[cdz.name.toLowerCase()] = { cdzEmail: cdz.email, cdzName: cdz.name };
  for (const a of cdz.aliases) {
    SUPERVISOR_TO_CDZ[a.trim().toLowerCase()] = { cdzEmail: cdz.email, cdzName: cdz.name };
  }
  for (const s of cdz.supervisors) {
    SUPERVISOR_TO_CDZ[s.trim().toLowerCase()] = { cdzEmail: cdz.email, cdzName: cdz.name };
  }
}

function normName(s: unknown): string {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

let managersCache: ManagerUser[] | null | undefined = undefined;
let permissionsCache: Record<string, CdzPermissions> | null | undefined = undefined;
let passwordsCache: Record<string, string> | undefined = undefined;
let tokenVersionsCache: Record<string, number> | undefined = undefined;
let usedNoncesCache: Record<string, number> | undefined = undefined;

const DEFAULT_SERVER_PERMISSIONS: Record<string, CdzPermissions> = {
  'zaineb.zarrouki@vilavi.tn': {
    allowedModules: ['pOverview', 'pFrigos', 'pInventaire'],
    allowedTeamEmails: [],
    isGlobalManager: true,
    nom: 'Zaineb Zarrouki',
    role: 'Back-Office National'
  },
  'bechir.h@vilavi.tn': {
    allowedModules: ['pInventaire'],
    allowedTeamEmails: [],
    isGlobalManager: false,
    nom: 'Bechir H',
    role: 'Service Logistique'
  },
  'tawef.khlifi@vilavi.tn': {
    allowedModules: ['pInventaire'],
    allowedTeamEmails: [],
    isGlobalManager: false,
    nom: 'Tawef Khlifi',
    role: 'Service Logistique'
  },
  'rafik.khefifi@vilavi.tn': {
    allowedModules: ['pOverview'],
    allowedTeamEmails: [],
    isGlobalManager: true,
    nom: 'Rafik Khefifi',
    role: 'Manager Opérations'
  }
};

function getEffectiveManagers(): ManagerUser[] {
  if (managersCache === undefined) {
    const saved = readJsonFile<ManagerUser[] | null>(MANAGERS_FILE, null);
    managersCache = Array.isArray(saved) && saved.length > 0 ? saved : null;
  }
  return managersCache || DEFAULT_MANAGERS;
}

function getEffectivePermissions(): Record<string, CdzPermissions> {
  if (permissionsCache === undefined) {
    const repoPerms =
      typeof REPO_PERMISSIONS_FILE === 'string' && PERMISSIONS_FILE !== REPO_PERMISSIONS_FILE
        ? readJsonFile<Record<string, CdzPermissions>>(REPO_PERMISSIONS_FILE, {})
        : {};
    const saved = readJsonFile<Record<string, CdzPermissions> | null>(PERMISSIONS_FILE, null);
    const savedObj = saved && typeof saved === 'object' ? saved : {};
    const merged: Record<string, CdzPermissions> = Object.create(null);
    Object.assign(merged, DEFAULT_SERVER_PERMISSIONS, repoPerms, savedObj);
    permissionsCache = merged;
  }
  return permissionsCache;
}

function getCachedPasswords(): Record<string, string> {
  if (passwordsCache === undefined) {
    const saved = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
    passwordsCache = saved && typeof saved === 'object' ? saved : {};
  }
  return passwordsCache;
}

function getUserTokenVersion(emailLower: string): number {
  if (tokenVersionsCache === undefined) {
    const saved = readJsonFile<Record<string, number>>(TOKEN_VERSIONS_FILE, {});
    tokenVersionsCache = saved && typeof saved === 'object' ? saved : {};
  }
  const v = tokenVersionsCache[emailLower];
  return typeof v === 'number' && Number.isFinite(v) ? v : 1;
}

async function bumpUserTokenVersion(emailLower: string): Promise<number> {
  return await withFileLock(TOKEN_VERSIONS_FILE, () => {
    const saved = readJsonFile<Record<string, number>>(TOKEN_VERSIONS_FILE, {});
    const current = typeof saved[emailLower] === 'number' && Number.isFinite(saved[emailLower]) ? saved[emailLower] : 1;
    const next = current + 1;
    saved[emailLower] = next;
    writeJsonFileAtomic(TOKEN_VERSIONS_FILE, saved);
    tokenVersionsCache = { ...saved };
    if (typeof scheduleRemoteAuthSync === 'function') {
      scheduleRemoteAuthSync();
    }
    return next;
  });
}

function loadUsedNonces(): Record<string, number> {
  if (usedNoncesCache === undefined) {
    const saved = readJsonFile<Record<string, number>>(USED_NONCES_FILE, {});
    usedNoncesCache = saved && typeof saved === 'object' ? saved : {};
  }
  return usedNoncesCache;
}

function isMagicNonceConsumed(nonce: string): boolean {
  if (!nonce) return true;
  const nonces = loadUsedNonces();
  const exp = nonces[nonce];
  return typeof exp === 'number' && exp > Date.now();
}

async function consumeMagicNonce(nonce: string, exp: number): Promise<void> {
  await withFileLock(USED_NONCES_FILE, () => {
    const now = Date.now();
    const saved = readJsonFile<Record<string, number>>(USED_NONCES_FILE, {});
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(saved)) {
      if (typeof v === 'number' && v > now) cleaned[k] = v;
    }
    cleaned[nonce] = exp;
    writeJsonFileAtomic(USED_NONCES_FILE, cleaned);
    usedNoncesCache = cleaned;
  });
}

function isKnownUser(emailLower: string): boolean {
  if (!emailLower || !emailLower.includes('@')) return false;
  if (ADMIN_EMAILS.has(emailLower)) return true;
  if (INVENTAIRE_DIRECTEUR_EMAILS.has(emailLower) || INVENTAIRE_LOGISTIQUE_EMAILS.has(emailLower)) return true;
  if (getEffectiveManagers().some((m) => m.email.toLowerCase() === emailLower)) return true;
  if (CDZ_LIST.some((c) => c.email.toLowerCase() === emailLower)) return true;
  if (SUPERVISOR_PROFILES.some((s) => s.email.toLowerCase() === emailLower)) return true;
  if (ALL_COLLABORATORS.some((c) => c.email.toLowerCase() === emailLower)) return true;
  const perms = getEffectivePermissions();
  if (Object.prototype.hasOwnProperty.call(perms, emailLower)) return true;
  return false;
}

function buildAuthUser(emailLower: string, authMethod: 'google' | 'password' = 'password'): AuthUser {
  const em = emailLower.trim().toLowerCase();
  const isAdmin = ADMIN_EMAILS.has(em);
  const canAccessVisites = CONFIDENTIEL_VISITE_EMAILS.includes(em);
  const perms = getEffectivePermissions();
  const userPerm = Object.prototype.hasOwnProperty.call(perms, em) ? perms[em] : undefined;
  const mgr = getEffectiveManagers().find((m) => m.email.toLowerCase() === em);
  const cdz = CDZ_LIST.find((c) => c.email.toLowerCase() === em);
  const sup = !cdz ? SUPERVISOR_PROFILES.find((s) => s.email.toLowerCase() === em) : undefined;
  const collab = ALL_COLLABORATORS.find((c) => c.email.toLowerCase() === em);

  const isGlobalManager = isAdmin
    || userPerm?.isGlobalManager === true
    || (!!mgr && userPerm?.isGlobalManager !== false);

  let baseModules: ModuleKey[];
  if (userPerm && Array.isArray(userPerm.allowedModules)) {
    baseModules = userPerm.allowedModules.filter(
      (m): m is ModuleKey => m === 'pOverview' || m === 'pFrigos' || m === 'pVisites' || m === 'pInventaire'
    );
  } else if (INVENTAIRE_LOGISTIQUE_EMAILS.has(em) && collab?.role === 'Service Logistique') {
    baseModules = ['pInventaire'];
  } else if (isAdmin || isGlobalManager || cdz || sup || collab) {
    baseModules = ['pOverview', 'pFrigos'];
  } else {
    baseModules = [];
  }

  const allowedSet = new Set<ModuleKey>(baseModules.filter((m) => m !== 'pVisites' || canAccessVisites));
  if (canAccessVisites) {
    allowedSet.add('pVisites');
  }
  if (isAdmin || INVENTAIRE_DIRECTEUR_EMAILS.has(em) || INVENTAIRE_LOGISTIQUE_EMAILS.has(em)) {
    allowedSet.add('pInventaire');
  }
  const canAccessInventaire = allowedSet.has('pInventaire');

  const nom = userPerm?.nom || mgr?.nom || cdz?.name || sup?.nom || collab?.nom || em;
  const role = isAdmin
    ? 'Admin'
    : (userPerm?.role || mgr?.role || (cdz ? 'CDZ' : sup ? 'SUP' : collab?.role || 'Utilisateur'));

  const passwords = getCachedPasswords();
  const hasCustomPassword = Boolean(Object.prototype.hasOwnProperty.call(passwords, em) && passwords[em]);

  return {
    email: em,
    nom,
    role,
    isAdmin,
    isGlobalManager,
    canAccessVisites,
    canAccessInventaire,
    allowedModules: Array.from(allowedSet),
    mustChangePassword: authMethod === 'google' ? false : !hasCustomPassword,
    authMethod
  };
}

function isExactOrBaseMatch(candidate: string, allowedSet: Set<string>): boolean {
  const c = normName(candidate);
  if (!c) return false;
  if (allowedSet.has(c)) return true;
  const withoutBis = c.replace(/_bis$/i, '').trim();
  if (withoutBis && allowedSet.has(withoutBis)) return true;
  return false;
}

function isRecordAuthorizedForUser(
  record: {
    chefZone?: string;
    superviseur?: string;
    emailCdz?: string;
    emailSup?: string;
    repr?: string;
    realisePar?: string;
    demandeur?: string;
    visiteurEmail?: string;
  },
  authUser: AuthUser
): boolean {
  if (authUser.isAdmin || authUser.isGlobalManager) return true;

  const em = authUser.email.toLowerCase();
  const perms = getEffectivePermissions();
  const userPerm = Object.prototype.hasOwnProperty.call(perms, em) ? perms[em] : undefined;
  const allowedEmails = userPerm?.allowedTeamEmails;
  const cdz = CDZ_LIST.find((c) => c.email.toLowerCase() === em);
  const supProfile = !cdz ? SUPERVISOR_PROFILES.find((s) => s.email.toLowerCase() === em) : undefined;

  // Supervisor (SUP) without explicit custom team list: strict own scope only (NO full chefZone access)
  if (supProfile && (!allowedEmails || allowedEmails.length === 0)) {
    const supAllowed = new Set<string>([
      em,
      normName(supProfile.nom),
      ...supProfile.nomVariants.map((v) => normName(v)),
      ...(supProfile.codesPrv || []).map((c) => normName(c))
    ]);

    if (record.emailSup && normName(record.emailSup) === em) return true;
    if (record.visiteurEmail && normName(record.visiteurEmail) === em) return true;
    if (record.superviseur && isExactOrBaseMatch(record.superviseur, supAllowed)) return true;
    if (record.realisePar && isExactOrBaseMatch(record.realisePar, supAllowed)) return true;
    if (record.demandeur && isExactOrBaseMatch(record.demandeur, supAllowed)) return true;
    if (record.repr && isExactOrBaseMatch(record.repr, supAllowed)) return true;
    return false;
  }

  // CDZ or custom team permissions
  const teamEmails = (allowedEmails && allowedEmails.length > 0)
    ? allowedEmails
    : (cdz ? cdz.teamEmails : [em]);
  const allowedEmailSet = new Set(teamEmails.map((e) => normName(e)));
  allowedEmailSet.add(em);

  if (record.emailCdz && allowedEmailSet.has(normName(record.emailCdz))) return true;
  if (record.emailSup && allowedEmailSet.has(normName(record.emailSup))) return true;
  if (record.visiteurEmail && allowedEmailSet.has(normName(record.visiteurEmail))) return true;

  const allowedNameSet = new Set<string>(allowedEmailSet);
  if (cdz) {
    allowedNameSet.add(normName(cdz.name));
    cdz.aliases.forEach((a) => allowedNameSet.add(normName(a)));
    cdz.supervisors.forEach((s) => allowedNameSet.add(normName(s)));
  }
  for (const collab of ALL_COLLABORATORS) {
    if (allowedEmailSet.has(normName(collab.email))) {
      allowedNameSet.add(normName(collab.nom));
      const baseName = collab.nom.replace(/\s*\([^)]*\)/, '').trim();
      if (baseName) allowedNameSet.add(normName(baseName));
    }
  }
  for (const sup of SUPERVISOR_PROFILES) {
    if (allowedEmailSet.has(normName(sup.email))) {
      allowedNameSet.add(normName(sup.nom));
      sup.nomVariants.forEach((v) => allowedNameSet.add(normName(v)));
    }
  }

  if (record.chefZone) {
    const cz = normName(record.chefZone);
    if (isExactOrBaseMatch(cz, allowedNameSet)) return true;
    const mapped = SUPERVISOR_TO_CDZ[cz];
    if (mapped && (normName(mapped.cdzEmail) === em || isExactOrBaseMatch(mapped.cdzName, allowedNameSet))) {
      return true;
    }
  }
  if (record.superviseur) {
    const supVal = normName(record.superviseur);
    if (isExactOrBaseMatch(supVal, allowedNameSet)) return true;
    const mapped = SUPERVISOR_TO_CDZ[supVal];
    if (mapped && (normName(mapped.cdzEmail) === em || isExactOrBaseMatch(mapped.cdzName, allowedNameSet))) {
      return true;
    }
  }
  if (record.realisePar && isExactOrBaseMatch(record.realisePar, allowedNameSet)) return true;
  if (record.demandeur && isExactOrBaseMatch(record.demandeur, allowedNameSet)) return true;
  if (record.repr && isExactOrBaseMatch(record.repr, allowedNameSet)) return true;

  return false;
}

// =========================================================================
// SESSION SECRET, HMAC COOKIES, MAGIC TOKENS & SCRYPT PASSWORD HASHING
// =========================================================================
function getSessionSecret(): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) return envSecret;

  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const persisted = fs.readFileSync(SESSION_SECRET_FILE, 'utf-8').trim();
      if (persisted.length >= 32) return persisted;
    }
  } catch {}

  const generated = crypto.randomBytes(32).toString('hex');
  if (process.env.NODE_ENV === 'production') {
    console.warn('[Auth] Variable d\'environnement SESSION_SECRET non définie : les sessions seront invalidées lors des redémarrages du conteneur. Configurez SESSION_SECRET dans les paramètres Render.');
  }
  try {
    writeFileAtomic(SESSION_SECRET_FILE, generated);
    try { fs.chmodSync(SESSION_SECRET_FILE, 0o600); } catch {}
  } catch (e) {
    console.warn('Impossible de persister session_secret.txt:', e);
  }
  return generated;
}

const SESSION_SECRET = getSessionSecret();
const SESSION_COOKIE_NAME = 'eskiflow_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAGIC_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function signHmac(data: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createSessionToken(email: string, authMethod: 'google' | 'password' = 'password'): string {
  const em = email.trim().toLowerCase();
  const now = Date.now();
  const payload = {
    typ: 'session',
    email: em,
    am: authMethod,
    tv: getUserTokenVersion(em),
    iat: now,
    exp: now + SESSION_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signHmac(`session:${encoded}`);
  return `${encoded}.${sig}`;
}

function verifySessionTokenWithMeta(token: string): { email: string; authMethod: 'google' | 'password' } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = signHmac(`session:${encoded}`);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      typ?: string;
      email?: string;
      am?: string;
      tv?: number;
      exp?: number;
    };
    if (parsed.typ !== 'session' || typeof parsed.email !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    const em = parsed.email.trim().toLowerCase();
    const expectedTv = getUserTokenVersion(em);
    if (typeof parsed.tv === 'number' && parsed.tv !== expectedTv) {
      return null;
    }
    return {
      email: em,
      authMethod: parsed.am === 'google' ? 'google' : 'password'
    };
  } catch {
    return null;
  }
}

function verifySessionToken(token: string): { email: string } | null {
  const verified = verifySessionTokenWithMeta(token);
  return verified ? { email: verified.email } : null;
}

const GOOGLE_OAUTH_COOKIE_NAME = 'eskiflow_oauth_tx';
const GOOGLE_OAUTH_TX_TTL_MS = 10 * 60 * 1000;

function createGoogleOAuthTxToken(state: string, codeVerifier: string): string {
  const payload = {
    typ: 'google_oauth_tx',
    state,
    cv: codeVerifier,
    exp: Date.now() + GOOGLE_OAUTH_TX_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signHmac(`oauth:${encoded}`);
  return `${encoded}.${sig}`;
}

function verifyGoogleOAuthTxToken(token: string): { state: string; codeVerifier: string } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = signHmac(`oauth:${encoded}`);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      typ?: string;
      state?: string;
      cv?: string;
      exp?: number;
    };
    if (
      parsed.typ !== 'google_oauth_tx' ||
      typeof parsed.state !== 'string' ||
      typeof parsed.cv !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (!parsed.state || !parsed.cv || parsed.exp <= Date.now()) return null;
    return { state: parsed.state, codeVerifier: parsed.cv };
  } catch {
    return null;
  }
}

function isAllowedGoogleWorkspaceEmail(email: string, checkKnown: (em: string) => boolean): boolean {
  const em = String(email || '').trim().toLowerCase();
  return em.endsWith('@vilavi.tn') && checkKnown(em);
}

function createMagicToken(email: string): string {
  const em = email.trim().toLowerCase();
  const now = Date.now();
  const payload = {
    typ: 'magic',
    email: em,
    tv: getUserTokenVersion(em),
    nonce: crypto.randomBytes(12).toString('hex'),
    iat: now,
    exp: now + MAGIC_TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signHmac(`magic:${encoded}`);
  return `${encoded}.${sig}`;
}

function verifyMagicToken(token: string): { email: string; nonce: string; exp: number } | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = signHmac(`magic:${encoded}`);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      typ?: string;
      email?: string;
      tv?: number;
      nonce?: string;
      exp?: number;
    };
    if (parsed.typ !== 'magic' || typeof parsed.email !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Date.now()) return null;
    const em = parsed.email.trim().toLowerCase();
    const expectedTv = getUserTokenVersion(em);
    if (typeof parsed.tv === 'number' && parsed.tv !== expectedTv) {
      return null;
    }
    const nonce = typeof parsed.nonce === 'string' ? parsed.nonce : '';
    if (nonce && isMagicNonceConsumed(nonce)) {
      return null;
    }
    return { email: em, nonce, exp: parsed.exp };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function setSessionCookie(req: Request, res: Response, email: string, authMethod: 'google' | 'password' = 'password'): void {
  const token = createSessionToken(email, authMethod);
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`
  ];
  if (isRequestHttps(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isRequestHttps(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function setGoogleOAuthTxCookie(req: Request, res: Response, txToken: string): void {
  const maxAgeSec = Math.floor(GOOGLE_OAUTH_TX_TTL_MS / 1000);
  const parts = [
    `${GOOGLE_OAUTH_COOKIE_NAME}=${encodeURIComponent(txToken)}`,
    'Path=/api/auth/google',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`
  ];
  if (isRequestHttps(req)) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearGoogleOAuthTxCookie(req: Request, res: Response): void {
  const parts = [
    `${GOOGLE_OAUTH_COOKIE_NAME}=`,
    'Path=/api/auth/google',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isRequestHttps(req)) {
    parts.push('Secure');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyScryptHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyLegacySha256(password: string, storedHash: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(storedHash)) return false;
  const candidate = crypto.createHash('sha256').update(password, 'utf-8').digest('hex');
  return timingSafeEqualStr(candidate.toLowerCase(), storedHash.toLowerCase());
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

let lastUserActivityAt = Date.now();

function touchUserActivity(): void {
  lastUserActivityAt = Date.now();
}

function isMemoryPressureHigh(): boolean {
  try {
    return process.memoryUsage().heapUsed > 230 * 1024 * 1024;
  } catch {
    return false;
  }
}

function getAuthenticatedUserFromRequest(req: Request): AuthUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  const verified = verifySessionTokenWithMeta(rawToken);
  if (!verified || !isKnownUser(verified.email)) return null;
  touchUserActivity();
  return buildAuthUser(verified.email, verified.authMethod);
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = getAuthenticatedUserFromRequest(req);
  if (!user) {
    res.status(401).json({ success: false, error: 'Authentification requise' });
    return;
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ success: false, error: 'Authentification requise' });
    return;
  }
  if (!req.authUser.isAdmin) {
    res.status(403).json({ success: false, error: 'Accès réservé à l\'administrateur' });
    return;
  }
  next();
}

// =========================================================================
// RATE LIMITER & SECURITY HEADERS
// =========================================================================
interface RateLimitBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const buckets = new Map<string, RateLimitBucket>();

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) {
        buckets.delete(k);
      }
    }
  }, Math.max(options.windowMs, 60_000));
  timer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
      next();
      return;
    }
    bucket.count += 1;
    if (bucket.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        success: false,
        error: 'Trop de requêtes, veuillez réessayer plus tard.'
      });
      return;
    }
    next();
  };
}

const isDevEnv = process.env.npm_lifecycle_event === 'dev' || process.env.NODE_ENV === 'development';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

// Security headers middleware
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  if (isRequestHttps(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  const scriptSrc = isDevEnv ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self'";
  const connectSrc = isDevEnv ? "connect-src 'self' ws: wss:" : "connect-src 'self'";
  const csp = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://tile.openstreetmap.org",
    connectSrc,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ');
  res.setHeader('Content-Security-Policy', csp);
  next();
});

const authStrictLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 30, keyPrefix: 'auth-strict' });
const authGeneralLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 120, keyPrefix: 'auth-gen' });
const syncLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 90, keyPrefix: 'sync' });
const webhookLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 60, keyPrefix: 'webhook' });

app.use('/api/auth', authGeneralLimiter);

// =========================================================================
// HEALTHCHECK
// =========================================================================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    status: 'healthy',
    uptime: Math.round(process.uptime()),
    timestamp: new Date().toISOString()
  });
});

// =========================================================================
// PARSING & DATA INTEGRITY HELPERS
// =========================================================================
function norm(h: unknown): string {
  return String(h == null ? '' : h)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s.,\-/\\]+/g, '_')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^_+|_+$/g, '');
}

const GENERIC_SHORT_CANDIDATES = new Set([
  'id', 'code', 'nom', 'statut', 'etat', 'date', 'par', 'ht', 'map', 'lat', 'lng', 'sup', 'desc', 'mois'
]);

function findCol(keys: string[], ...candidates: string[]): string | null {
  for (const c of candidates) {
    if (keys.includes(c)) return c;
  }
  for (const c of candidates) {
    if (GENERIC_SHORT_CANDIDATES.has(c) || c.length < 4) continue;
    const found = keys.find(
      (k) => k === c || k.startsWith(c + '_') || k.endsWith('_' + c) || k.includes('_' + c + '_')
    );
    if (found) return found;
  }
  for (const c of candidates) {
    if (GENERIC_SHORT_CANDIDATES.has(c) || c.length < 4) continue;
    const found = keys.find((k) => k.includes(c));
    if (found) return found;
  }
  return null;
}

function cleCode(v: unknown): string {
  const t = String(v == null ? '' : v).trim();
  if (t === '') return '';
  const compact = t.replace(/\s+/g, '');
  if (/^\d{1,15}$/.test(compact)) {
    return String(Number(compact));
  }
  if (/^\d{1,15}[.,]0+$/.test(compact)) {
    return String(Number(compact.replace(',', '.')));
  }
  return t;
}

function num(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = parseFloat(String(v || '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

function formatUtcYmd(year: number, month: number, day: number): string {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return '';
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return '';
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function isoDate(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return '';
    return formatUtcYmd(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }
  if (typeof v === 'number' && v > 20000 && v < 60000) {
    const date = new Date(Math.round((v - 25569) * 86400 * 1000));
    if (isNaN(date.getTime())) return '';
    return formatUtcYmd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  const s = String(v).trim();
  if (!s) return '';

  // DD/MM/YYYY (with optional time)
  const m1 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/);
  if (m1) {
    return formatUtcYmd(parseInt(m1[3], 10), parseInt(m1[2], 10), parseInt(m1[1], 10));
  }
  // YYYY-MM-DD (with optional T... or time)
  const m2 = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m2) {
    return formatUtcYmd(parseInt(m2[1], 10), parseInt(m2[2], 10), parseInt(m2[3], 10));
  }
  // DD-MM-YYYY
  const m3 = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})(?:\s.*)?$/);
  if (m3) {
    return formatUtcYmd(parseInt(m3[3], 10), parseInt(m3[2], 10), parseInt(m3[1], 10));
  }
  return '';
}

function isoToUtcMs(iso: string): number | null {
  if (!iso) return null;
  const p = iso.split('-');
  if (p.length !== 3) return null;
  const y = parseInt(p[0], 10);
  const m = parseInt(p[1], 10);
  const d = parseInt(p[2], 10);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  return Date.UTC(y, m - 1, d);
}

function formatMajDate(now = new Date()): string {
  const z = (n: number) => String(n).padStart(2, '0');
  return `${z(now.getDate())}/${z(now.getMonth() + 1)}/${now.getFullYear()} ${z(now.getHours())}:${z(now.getMinutes())}`;
}

function isNonEmptyRow(row: unknown): row is unknown[] {
  return Array.isArray(row) && row.some((cell) => cell !== undefined && cell !== null && String(cell).trim() !== '');
}

const FRZ_CHAMPS: Record<string, string[]> = {
  serial: ['serialnumber', 'serial_number', 'serial', 'n_serie', 'no_serie', 'num_serie', 'matricule', 'appareil', 'materiel', 'code_materiel'],
  codeClient: ['code_client', 'client_code', 'code_clt', 'clt_code', 'code'],
  nomClient: ['nom_client', 'client_nom', 'raison_sociale', 'raison_social', 'nom', 'client', 'libelle_client'],
  habillage: ['habilliage', 'habillage', 'marque', 'plv'],
  usage: ['usage', 'type_usage'],
  statutFrz: ['statut_frz', 'statut_frigo', 'statut', 'etat_frz', 'etat'],
  annee: ['annee', 'year', 'annee_mise_en_place', 'annee_mep'],
  map: ['map', 'coordonnees', 'coords', 'gps', 'position'],
  nbFrz: ['nb_frz', 'nombre_frz', 'nombre', 'qte', 'quantite'],
  datePremFact: ['date_premiere_facture', 'date_1ere_facture', 'date_premiere_fact', 'date_1er_achat', 'date_prem_fac'],
  dateDerFact: ['date_derniere_facture', 'date_derniere_fact', 'date_dernier_achat', 'date_der_fac'],
  nbScan: ['nb_scan', 'nb_scans', 'nombre_scans', 'scans', 'total_scans'],
  dateDernScan: ['date_dernier_scan', 'date_dern_scan', 'dernier_scan', 'last_scan'],
  confFrzGps: ['conf_frz_gps', 'conf_gps'],
  gpsVisit: ['gps_visit', 'gps_visite'],
  confClt: ['conf_clt', 'conf_client'],
  contrat: ['contrat', 'type_contrat', 'num_contrat'],
  date: ['date', 'date_contrat', 'date_signature'],
  statut: ['statut_contrat', 'statut'],
  classe: ['classe', 'classification', 'segment'],
  codeRep: ['code_rep', 'rep_code', 'code_commercial'],
  nomRep: ['nom_rep', 'rep_nom', 'representant', 'commercial'],
  superviseur: ['superviseur', 'sup', 'nom_sup'],
  chefZone: ['chef_de_zone', 'chef_zone', 'nom_chef_zone', 'nom_chef'],
  emailCdz: ['@_cdz', 'at_cdz', 'email_cdz', 'cdz_email', 'mail_cdz', 'cdz_mail'],
  emailSup: ['@_superviseur', 'at_superviseur', 'email_sup', 'sup_email', 'mail_sup', 'sup_mail'],
  score: ['score', 'note', 'scoring'],
  risque: ['statut_risque_et', 'statut_risque', 'risque', 'niveau_risque', 'risk'],
  actions: ['actions', 'action', 'action_a_mener', 'consigne'],
  impactScan: ['impact_scan'],
  impactActivation: ['impact_activation'],
  impactRythmeVente: ['impact_rythme_vente'],
  impactStatut: ['impact_statut'],
  impactDetection: ['impact_detection'],
  impactGps: ['impact_gps'],
  impactContrat: ['impact_contrat']
};

// =========================================================================
// GOOGLE DRIVE DOWNLOADER (TIMEOUTS + SAFE HTML CHECK + NO AUTH FORWARDING)
// =========================================================================
function isHtmlResponse(buf: Buffer, contentType?: string | null): boolean {
  if (contentType && contentType.toLowerCase().includes('text/html')) return true;
  const sample = buf.subarray(0, 512).toString('utf-8').replace(/^\uFEFF/, '').trimStart().toLowerCase();
  return sample.startsWith('<!doctype html') || sample.startsWith('<html');
}

const preferredDriveMode = new Map<string, 'export' | 'uc'>();

async function fetchDriveCandidate(url: string, label: string, externalSignal?: AbortSignal): Promise<Buffer | null> {
  try {
    const timeoutSignal = AbortSignal.timeout(18000);
    const signal = externalSignal ? AbortSignal.any([timeoutSignal, externalSignal]) : timeoutSignal;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      redirect: 'follow',
      signal
    });
    if (!res.ok) {
      console.warn(`[DriveFetch] ${label} HTTP ${res.status}`);
      return null;
    }
    const arr = await res.arrayBuffer();
    const buf = Buffer.from(arr);
    if (buf.length === 0 || isHtmlResponse(buf, res.headers.get('content-type'))) {
      console.warn(`[DriveFetch] ${label} réponse vide ou HTML reçue`);
      return null;
    }
    return buf;
  } catch (err: unknown) {
    if (!(externalSignal?.aborted)) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[DriveFetch] ${label} erreur:`, msg);
    }
    return null;
  }
}

async function downloadDriveFileBuffer(fileId: string, gid?: string): Promise<Buffer> {
  if (!isValidDriveId(fileId)) {
    throw new Error('Identifiant Google Drive invalide');
  }

  const cacheKey = `${fileId}:${gid || 'default'}`;
  const exportUrl = gid
    ? `https://docs.google.com/spreadsheets/d/${fileId}/export?format=csv&gid=${encodeURIComponent(gid)}&_t=${Date.now()}`
    : `https://docs.google.com/spreadsheets/d/${fileId}/export?format=xlsx&_t=${Date.now()}`;
  const directUrl = `https://drive.google.com/uc?export=download&id=${fileId}&confirm=t`;

  // Pour un Google Sheet ciblé par gid, utiliser directement l'export CSV rapide sans gaspiller de requête sur /uc
  if (gid) {
    const csvBuf = await fetchDriveCandidate(exportUrl, `csv(${fileId}:${gid})`);
    if (csvBuf) return csvBuf;
    const xlsxFallbackUrl = `https://docs.google.com/spreadsheets/d/${fileId}/export?format=xlsx&_t=${Date.now()}`;
    const xlsxBuf = await fetchDriveCandidate(xlsxFallbackUrl, `xlsx-fallback(${fileId})`);
    if (xlsxBuf) return xlsxBuf;
    throw new Error(`Échec du téléchargement Google Sheets (${fileId})`);
  }

  // Si un endpoint a déjà réussi précédemment pour ce fichier, l'essayer en direct en priorité
  const preferred = preferredDriveMode.get(cacheKey);
  if (preferred === 'export') {
    const fast = await fetchDriveCandidate(exportUrl, `export(${fileId})`);
    if (fast) return fast;
  } else if (preferred === 'uc') {
    const fast = await fetchDriveCandidate(directUrl, `uc(${fileId})`);
    if (fast) return fast;
  }

  // Sinon, lancer export et téléchargement direct en parallèle (le plus rapide gagne immédiatement)
  const raceCtrl = new AbortController();
  try {
    const winner = await Promise.any([
      fetchDriveCandidate(exportUrl, `export(${fileId})`, raceCtrl.signal).then((b) => {
        if (!b) throw new Error('export failed');
        preferredDriveMode.set(cacheKey, 'export');
        raceCtrl.abort();
        return b;
      }),
      fetchDriveCandidate(directUrl, `uc(${fileId})`, raceCtrl.signal).then((b) => {
        if (!b) throw new Error('uc failed');
        preferredDriveMode.set(cacheKey, 'uc');
        raceCtrl.abort();
        return b;
      })
    ]);
    return winner;
  } catch {
    raceCtrl.abort();
  }

  throw new Error(`Échec du téléchargement Google Drive (${fileId})`);
}

// =========================================================================
// SYNC STATUS LOGGING & SERIALIZED/DEBOUNCED EXCEL JOURNAL
// =========================================================================
interface BaseSyncState {
  name: string;
  sourceType: string;
  fileId: string;
  gid?: string;
  sheet?: string;
  status: 'SUCCESS' | 'ERROR';
  lastSync: string;
  lastSuccess: string;
  totalRecords: number;
  matchedCount?: number;
  durationMs: number;
  error: string | null;
  sourceUsed: string;
}

interface SyncStatusData {
  lastUpdated: string;
  bases: {
    tasks: BaseSyncState;
    clients: BaseSyncState;
    frigos: BaseSyncState;
  };
  history: Array<{
    timestamp: string;
    dateFormatted: string;
    base: 'tasks' | 'clients' | 'frigos';
    baseName: string;
    status: 'SUCCESS' | 'ERROR';
    records: number;
    durationMs: number;
    error: string | null;
    sourceUsed?: string;
  }>;
}

function getInitialSyncStatus(): SyncStatusData {
  return {
    lastUpdated: '',
    bases: {
      tasks: {
        name: 'Tâches Commerciales',
        sourceType: 'Google Sheet (Export CSV)',
        fileId: CONFIG_DRIVE.TASKS_FILE_ID,
        gid: CONFIG_DRIVE.TASKS_GID,
        status: 'SUCCESS',
        lastSync: '',
        lastSuccess: '',
        totalRecords: 0,
        durationMs: 0,
        error: null,
        sourceUsed: 'Google Sheet (Feuille Tâches)'
      },
      clients: {
        name: 'Base Clients',
        sourceType: 'Google Drive (Classeur XLSX)',
        fileId: CONFIG_DRIVE.CLIENTS_FILE_ID,
        status: 'SUCCESS',
        lastSync: '',
        lastSuccess: '',
        totalRecords: 0,
        durationMs: 0,
        error: null,
        sourceUsed: 'Google Drive (Base Clients)'
      },
      frigos: {
        name: 'Parc Frigos',
        sourceType: 'Google Drive (FREEZER_LISTING)',
        fileId: CONFIG_DRIVE.FRIGOS_FILE_ID,
        sheet: CONFIG_DRIVE.FRIGOS_SHEET,
        status: 'SUCCESS',
        lastSync: '',
        lastSuccess: '',
        totalRecords: 0,
        durationMs: 0,
        error: null,
        sourceUsed: 'Google Drive (FREEZER_LISTING)'
      }
    },
    history: []
  };
}

let excelDebounceTimer: NodeJS.Timeout | null = null;
let pendingExcelPromise: Promise<void> | null = null;

function writeSyncExcelNow(data?: SyncStatusData): Promise<void> {
  return withFileLock(SYNC_EXCEL_FILE, () => {
    try {
      const state = data || readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
      const wb = XLSX.utils.book_new();

      const etatRows = Object.entries(state.bases || {}).map(([, b]) => ({
        'Base de données': b.name,
        'Statut': b.status === 'SUCCESS' ? '✅ Succès' : '❌ Erreur',
        'Dernière synchronisation': b.lastSync || '—',
        'Dernière réussite': b.lastSuccess || '—',
        'Enregistrements chargés': b.totalRecords || 0,
        'Durée (ms)': b.durationMs || 0,
        'Source utilisée': b.sourceUsed || '—',
        "Message d'erreur": b.error || ''
      }));
      if (etatRows.length === 0) {
        etatRows.push({
          'Base de données': 'Aucune synchronisation encore effectuée',
          'Statut': '—',
          'Dernière synchronisation': '—',
          'Dernière réussite': '—',
          'Enregistrements chargés': 0,
          'Durée (ms)': 0,
          'Source utilisée': '—',
          "Message d'erreur": ''
        });
      }
      const ws1 = XLSX.utils.json_to_sheet(etatRows);
      ws1['!cols'] = [{ wch: 28 }, { wch: 12 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 12 }, { wch: 40 }, { wch: 50 }];
      XLSX.utils.book_append_sheet(wb, ws1, 'État Actuel');

      const histRows = (state.history || []).map((h) => ({
        'Date & Heure': h.dateFormatted,
        'Base de données': h.baseName,
        'Statut': h.status === 'SUCCESS' ? '✅ Succès' : '❌ Erreur',
        'Lignes chargées': h.records || 0,
        'Durée (ms)': h.durationMs || 0,
        'Source': h.sourceUsed || '—',
        'Erreur / Détails': h.error || ''
      }));
      if (histRows.length === 0) {
        histRows.push({
          'Date & Heure': '—',
          'Base de données': 'Aucun historique disponible',
          'Statut': '—',
          'Lignes chargées': 0,
          'Durée (ms)': 0,
          'Source': '—',
          'Erreur / Détails': ''
        });
      }
      const ws2 = XLSX.utils.json_to_sheet(histRows);
      ws2['!cols'] = [{ wch: 22 }, { wch: 28 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 40 }, { wch: 50 }];
      XLSX.utils.book_append_sheet(wb, ws2, 'Historique');

      const tmpExcelPath = `${SYNC_EXCEL_FILE}.${process.pid}.${Date.now()}.tmp.xlsx`;
      try {
        XLSX.writeFile(wb, tmpExcelPath);
        fs.renameSync(tmpExcelPath, SYNC_EXCEL_FILE);
      } catch (e) {
        try {
          if (fs.existsSync(tmpExcelPath)) fs.unlinkSync(tmpExcelPath);
        } catch {}
        throw e;
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn('[SyncExcel] Erreur génération Excel:', msg);
    }
  });
}

function scheduleWriteSyncExcel(data?: SyncStatusData): void {
  if (excelDebounceTimer) {
    clearTimeout(excelDebounceTimer);
  }
  excelDebounceTimer = setTimeout(() => {
    excelDebounceTimer = null;
    pendingExcelPromise = writeSyncExcelNow(data).finally(() => {
      pendingExcelPromise = null;
    });
  }, 400);
  excelDebounceTimer.unref();
}

async function logSyncEvent(
  baseKey: 'tasks' | 'clients' | 'frigos',
  info: {
    status: 'SUCCESS' | 'ERROR';
    records: number;
    durationMs: number;
    error?: string | null;
    sourceUsed?: string;
    fileId?: string;
    matchedCount?: number;
  }
): Promise<void> {
  try {
    const updatedState = await withFileLock(SYNC_STATUS_FILE, () => {
      const state = readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
      const now = new Date();
      const z = (n: number) => String(n).padStart(2, '0');
      const dateFormatted = `${z(now.getDate())}/${z(now.getMonth() + 1)}/${now.getFullYear()} ${z(now.getHours())}:${z(now.getMinutes())}:${z(now.getSeconds())}`;

      state.lastUpdated = dateFormatted;
      if (!state.bases) state.bases = getInitialSyncStatus().bases;
      if (!state.history) state.history = [];

      const baseObj = state.bases[baseKey] || getInitialSyncStatus().bases[baseKey];
      baseObj.status = info.status;
      baseObj.lastSync = dateFormatted;
      baseObj.durationMs = info.durationMs;

      if (info.fileId) baseObj.fileId = info.fileId;
      if (info.sourceUsed) baseObj.sourceUsed = info.sourceUsed;
      if (info.matchedCount !== undefined) baseObj.matchedCount = info.matchedCount;

      if (info.status === 'SUCCESS') {
        baseObj.lastSuccess = dateFormatted;
        baseObj.totalRecords = info.records;
        baseObj.error = null;
      } else {
        baseObj.error = info.error || 'Erreur lors du traitement';
      }

      state.bases[baseKey] = baseObj;

      state.history.unshift({
        timestamp: now.toISOString(),
        dateFormatted,
        base: baseKey,
        baseName: baseObj.name || baseKey,
        status: info.status,
        records: info.records,
        durationMs: info.durationMs,
        error: info.error || null,
        sourceUsed: info.sourceUsed || baseObj.sourceUsed
      });

      if (state.history.length > 100) {
        state.history = state.history.slice(0, 100);
      }

      writeJsonFileAtomic(SYNC_STATUS_FILE, state);
      return state;
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[SyncStatus] Erreur écriture log:', msg);
  }
}

// =========================================================================
// KEYED MEMORY CACHES, GZIP PAYLOADS & IN-FLIGHT COALESCING
// =========================================================================
function buildHeaderIndex(headers: string[]): Record<string, number> {
  const map: Record<string, number> = Object.create(null);
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    if (h) map[h] = i;
  }
  return map;
}

const XLSX_READ_OPTS: XLSX.ParsingOptions = {
  cellStyles: false,
  cellFormula: false,
  cellHTML: false,
  cellNF: false,
  bookVBA: false
};

const yieldToEventLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function parseCsvMatrix(csvText: string): string[][] {
  const clean = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const firstNl = clean.indexOf('\n');
  const firstLine = firstNl >= 0 ? clean.slice(0, firstNl) : clean;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const sep = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < clean.length && clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === sep) {
        row.push(field);
        field = '';
      } else if (ch === '\r') {
        if (i + 1 < clean.length && clean[i + 1] === '\n') i++;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

let xlsxParseQueue: Promise<unknown> = Promise.resolve();

function withXlsxParseLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const next = xlsxParseQueue.then(() => fn(), () => fn());
  xlsxParseQueue = next.catch(() => undefined);
  return next;
}

const CLIENTS_CACHE_TTL = 10 * 60 * 1000; // 10 minutes
const SYNC_CACHE_TTL = 4 * 60 * 1000; // 4 minutes (hit direct sans requête Drive)
const SYNC_CACHE_STALE_TTL = 45 * 60 * 1000; // 45 minutes (Stale-While-Revalidate instantané)
const MAX_SYNC_CACHE_ENTRIES = 6;

function sendJsonCompressed(_req: Request, res: Response, payload: unknown): void {
  res.json(payload);
}

function buildScopedEtag(baseHash: string, authUser: AuthUser, extraScope = ''): string {
  const scopeSig = `${baseHash}:${authUser.email}:${authUser.role}:${authUser.isGlobalManager ? '1' : '0'}:${authUser.allowedModules.join(',')}:${extraScope}`;
  return `"${crypto.createHash('sha1').update(scopeSig).digest('hex').slice(0, 16)}"`;
}

function isIfNoneMatchHit(req: Request, etag: string): boolean {
  const raw = req.headers['if-none-match'];
  if (!raw || typeof raw !== 'string') return false;
  const cleanTarget = etag.replace(/^W\//i, '').trim();
  return raw
    .split(',')
    .some((part) => {
      const token = part.trim().replace(/^W\//i, '');
      return token === cleanTarget || token === '*';
    });
}

function sendSyncPayloadWithETag(req: Request, res: Response, payload: any, authUser: AuthUser, cacheMeta?: { contentHash: string; isDiskWarm?: boolean }): void {
  const etag = cacheMeta
    ? buildScopedEtag(cacheMeta.contentHash, authUser, cacheMeta.isDiskWarm ? 'warm' : 'live')
    : `"${crypto.createHash('sha1').update(JSON.stringify(payload) + ':' + authUser.email).digest('hex').slice(0, 16)}"`;
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('ETag', etag);
  if (isIfNoneMatchHit(req, etag)) {
    res.status(304).end();
    return;
  }
  res.json(payload);
}

interface ClientsIndexResult {
  clientsIndex: Record<string, any>;
  clientErrorMsg: string | null;
  durationMs: number;
  sourceUsed: string;
  isLive?: boolean;
}

const clientsIndexCache = new Map<string, { data: Record<string, any>; loadedAt: number; sourceUsed: string; isDiskWarm?: boolean }>();
const clientsInFlight = new Map<string, Promise<ClientsIndexResult>>();

const syncResponseCache = new Map<string, { gzPayload: Buffer; contentHash: string; loadedAt: number; isDiskWarm?: boolean }>();
const syncInFlight = new Map<string, Promise<any>>();
const bgRefreshAttemptedAt = new Map<string, number>();

function setSyncCacheEntry(cacheKey: string, payload: unknown, isDiskWarm: boolean): { contentHash: string; isDiskWarm: boolean } {
  const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf-8');
  const contentHash = crypto.createHash('sha1').update(jsonBuf).digest('hex').slice(0, 16);
  const gzPayload = zlib.gzipSync(jsonBuf, { level: 1 });
  if (syncResponseCache.has(cacheKey)) {
    syncResponseCache.delete(cacheKey);
  }
  syncResponseCache.set(cacheKey, { gzPayload, contentHash, loadedAt: Date.now(), isDiskWarm });
  while (syncResponseCache.size > MAX_SYNC_CACHE_ENTRIES) {
    const oldestKey = syncResponseCache.keys().next().value;
    if (oldestKey !== undefined) {
      syncResponseCache.delete(oldestKey);
    } else {
      break;
    }
  }
  return { contentHash, isDiskWarm };
}

function getSyncCachePayload<T>(entry: { gzPayload: Buffer }): T {
  const raw = zlib.gunzipSync(entry.gzPayload).toString('utf-8');
  return JSON.parse(raw) as T;
}

const cacheSweepTimer = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of clientsIndexCache.entries()) {
    if (now - v.loadedAt > CLIENTS_CACHE_TTL) {
      clientsIndexCache.delete(k);
    }
  }
  for (const [k, v] of syncResponseCache.entries()) {
    if (!v.isDiskWarm && now - v.loadedAt > SYNC_CACHE_STALE_TTL) {
      syncResponseCache.delete(k);
    }
  }
  for (const [k, ts] of bgRefreshAttemptedAt.entries()) {
    if (now - ts > 15 * 60 * 1000) {
      bgRefreshAttemptedAt.delete(k);
    }
  }
}, 5 * 60 * 1000);
cacheSweepTimer.unref();

async function loadClientsIndex(clientsFileId: string, forceRefresh = false, diskOnly = false): Promise<ClientsIndexResult> {
  const cached = clientsIndexCache.get(clientsFileId);
  if (!forceRefresh && cached) {
    if (diskOnly || (!cached.isDiskWarm && Date.now() - cached.loadedAt < CLIENTS_CACHE_TTL)) {
      return {
        clientsIndex: cached.data,
        clientErrorMsg: null,
        durationMs: 0,
        sourceUsed: cached.isDiskWarm ? `${cached.sourceUsed} (mémoire)` : `Google Sheet (${clientsFileId} - mémoire)`,
        isLive: !cached.isDiskWarm
      };
    }
  }

  const flightKey = `${clientsFileId}:${forceRefresh ? 'force' : diskOnly ? 'disk' : 'normal'}`;
  const existingFlight = clientsInFlight.get(flightKey);
  if (existingFlight) {
    return existingFlight;
  }

  const promise = (async (): Promise<ClientsIndexResult> => {
    const startClients = Date.now();
    let clientErrorMsg: string | null = null;
    const clientsIndex: Record<string, any> = {};
    let sourceUsed = '';
    let isLive = false;
    let clientBuffer: Buffer | null = null;

    if (!diskOnly) {
      try {
        clientBuffer = await downloadDriveFileBuffer(clientsFileId);
        if (clientBuffer && clientBuffer.length > 5000) {
          isLive = true;
          sourceUsed = `Google Sheet live (${clientsFileId})`;
          try {
            writeFileAtomic(CLIENTS_CACHE_XLSX, clientBuffer);
          } catch {}
        }
      } catch (err: unknown) {
        clientErrorMsg = err instanceof Error ? err.message : String(err);
        console.warn('Erreur téléchargement Drive base clients, repli cache local:', clientErrorMsg);
      }
    }

    if (!clientBuffer) {
      const cachedBuf = readDriveCacheFile(CLIENTS_CACHE_XLSX);
      if (cachedBuf) {
        clientBuffer = cachedBuf;
        sourceUsed = 'Cache local Base Clients (repli)';
      }
    }

    if (clientBuffer) {
      const bufToParse = clientBuffer;
      clientBuffer = null;
      try {
        await withXlsxParseLock(async () => {
          const clWb = XLSX.read(bufToParse, { type: 'buffer', ...XLSX_READ_OPTS });
          const clSheetName = clWb.SheetNames.find(
            (s) => s.toLowerCase().includes('client') || s.toLowerCase().includes('base')
          ) || clWb.SheetNames[0];
          const clSheet = clWb.Sheets[clSheetName];
          const rawClData: any[][] = clSheet ? XLSX.utils.sheet_to_json(clSheet, { header: 1 }) : [];
          if (rawClData.length >= 2) {
            const clHeads = (rawClData[0] || []).map(norm);
            const colIdx = buildHeaderIndex(clHeads);
            const colAt = (name: string | null) => (name && colIdx[name] !== undefined ? colIdx[name] : -1);

            const iCode = colAt(findCol(clHeads, 'code_client', 'client_code', 'code'));
            const iChef = colAt(findCol(clHeads, 'nom_chef_zone', 'chef_zone', 'chef'));
            const iCdr = colAt(findCol(clHeads, 'des_delegation', 'cdr', 'delegation'));
            const iRepr = colAt(findCol(clHeads, 'nom_rep', 'repr_nom', 'representant'));
            const iCodeRep = colAt(findCol(clHeads, 'code_rep', 'rep_code'));
            const iNom = colAt(findCol(clHeads, 'raison_social', 'client_nom', 'nom'));
            const iCa25 = colAt(findCol(clHeads, 'ca_2025', 'ca_ttc_sell_out_2025'));
            const iCa26 = colAt(findCol(clHeads, 'ca_2026', 'ca_ttc_sell_out_2026'));
            const iStatut = colAt(findCol(clHeads, 'statut'));
            const iDins = colAt(findCol(clHeads, 'date_inscription', 'date_insc'));
            const iLat = colAt(findCol(clHeads, 'latitude', 'lat'));
            const iLng = colAt(findCol(clHeads, 'longitude', 'lng'));
            const iHab = colAt(findCol(clHeads, 'etat_d_avancement_habillage', 'habillage'));
            const iNbrFrz = colAt(findCol(clHeads, 'nbr_frz', 'nombre_frz', 'frigos'));
            const iAct = colAt(findCol(clHeads, 'activite', 'activity'));
            const iClasse = colAt(findCol(clHeads, 'classe', 'segment'));
            const iDateDernFact = colAt(findCol(clHeads, 'date_derniere_facture', 'date_der_fac'));
            const iRout = colAt(findCol(clHeads, 'routing', 'tournee'));
            const iGsm = colAt(findCol(clHeads, 'gsm_sys', 'gsm_fid', 'gsm'));

            for (let rIdx = 1; rIdx < rawClData.length; rIdx++) {
              if (rIdx % 2500 === 0) await yieldToEventLoop();
              const r = rawClData[rIdx];
              if (!isNonEmptyRow(r)) continue;
              const code = cleCode(iCode >= 0 ? r[iCode] : '');
              if (code) {
                const dateInsc = iDins >= 0 ? isoDate(r[iDins]) : '';
                const clientEntry = {
                  code,
                  chef: String(iChef >= 0 ? r[iChef] || '' : '').trim(),
                  cdr: String(iCdr >= 0 ? r[iCdr] || '' : '').trim(),
                  repr: String(iRepr >= 0 ? r[iRepr] || '' : '').trim(),
                  codeRep: String(iCodeRep >= 0 ? r[iCodeRep] || '' : '').trim(),
                  nom: String(iNom >= 0 ? r[iNom] || '' : '').trim(),
                  ca25: iCa25 >= 0 ? num(r[iCa25]) : 0,
                  ca26: iCa26 >= 0 ? num(r[iCa26]) : 0,
                  statut: String(iStatut >= 0 ? r[iStatut] || '' : '').trim(),
                  dateInsc,
                  inscrit: Boolean(dateInsc),
                  lat: iLat >= 0 ? num(r[iLat]) : 0,
                  lng: iLng >= 0 ? num(r[iLng]) : 0,
                  habillage: String(iHab >= 0 ? r[iHab] || '' : '').trim(),
                  nbrFrz: iNbrFrz >= 0 ? num(r[iNbrFrz]) : 0,
                  activite: String(iAct >= 0 ? r[iAct] || '' : '').trim(),
                  classe: String(iClasse >= 0 ? r[iClasse] || '' : '').trim(),
                  dateDernFact: iDateDernFact >= 0 ? isoDate(r[iDateDernFact]) : '',
                  routing: String(iRout >= 0 ? r[iRout] || '' : '').trim(),
                  gsm: String(iGsm >= 0 ? r[iGsm] || '' : '').trim()
                };
                clientsIndex[code] = clientEntry;
                const unpadded = code.replace(/^0+/, '');
                if (unpadded && unpadded !== code) {
                  clientsIndex[unpadded] = clientEntry;
                }
              }
            }

            if (Object.keys(clientsIndex).length > 0) {
              clientsIndexCache.set(clientsFileId, {
                data: clientsIndex,
                loadedAt: Date.now(),
                sourceUsed,
                isDiskWarm: !isLive
              });
            }
          }
          rawClData.length = 0;
        });
      } catch (err: unknown) {
        clientErrorMsg = err instanceof Error ? err.message : String(err);
        console.warn('Erreur parsing base clients:', clientErrorMsg);
      }
    }

    return {
      clientsIndex,
      clientErrorMsg,
      durationMs: Date.now() - startClients,
      sourceUsed,
      isLive
    };
  })().finally(() => {
    clientsInFlight.delete(flightKey);
  });

  clientsInFlight.set(flightKey, promise);
  return promise;
}

async function withSyncCache<T extends { _isLive?: boolean }>(
  cacheKey: string,
  forceRefresh: boolean,
  liveLoader: () => Promise<T>,
  diskLoader?: () => Promise<T | null>,
  earlyNotModified?: { req: Request; res: Response; authUser: AuthUser }
): Promise<(T & { backgroundRefreshing?: boolean; _responded304?: boolean; _cacheMeta?: { contentHash: string; isDiskWarm?: boolean } })> {
  const triggerLiveRefresh = (): boolean => {
    const liveFlightKey = `${cacheKey}:live`;
    if (syncInFlight.has(liveFlightKey)) return true;
    const lastAttempt = bgRefreshAttemptedAt.get(cacheKey) || 0;
    if (Date.now() - lastAttempt < 2 * 60 * 1000) return false;
    bgRefreshAttemptedAt.set(cacheKey, Date.now());
    const p = liveLoader()
      .then((result) => {
        if (result) {
          const cleanResult = { ...result };
          delete cleanResult._isLive;
          setSyncCacheEntry(cacheKey, cleanResult, false);
          return cleanResult as T;
        }
        return result;
      })
      .catch((err) => {
        console.warn(`[BackgroundSync] ${cacheKey}:`, err instanceof Error ? err.message : err);
        return null as any;
      })
      .finally(() => {
        syncInFlight.delete(liveFlightKey);
      });
    syncInFlight.set(liveFlightKey, p);
    return true;
  };

  if (!forceRefresh) {
    const cached = syncResponseCache.get(cacheKey);
    if (cached) {
      const age = Date.now() - cached.loadedAt;
      if (!cached.isDiskWarm && age < SYNC_CACHE_TTL) {
        if (earlyNotModified) {
          const etag = buildScopedEtag(cached.contentHash, earlyNotModified.authUser, 'live');
          if (isIfNoneMatchHit(earlyNotModified.req, etag)) {
            earlyNotModified.res.setHeader('Cache-Control', 'private, no-cache');
            earlyNotModified.res.setHeader('Vary', 'Cookie');
            earlyNotModified.res.setHeader('ETag', etag);
            earlyNotModified.res.status(304).end();
            return { _responded304: true } as any;
          }
        }
        const payload = getSyncCachePayload<T>(cached);
        return { ...payload, _cacheMeta: { contentHash: cached.contentHash, isDiskWarm: false } };
      }
      if (cached.isDiskWarm || age < SYNC_CACHE_STALE_TTL) {
        const started = triggerLiveRefresh();
        const etagScope = cached.isDiskWarm ? 'warm' : 'live';
        if (earlyNotModified) {
          const etag = buildScopedEtag(cached.contentHash, earlyNotModified.authUser, etagScope);
          if (isIfNoneMatchHit(earlyNotModified.req, etag)) {
            earlyNotModified.res.setHeader('Cache-Control', 'private, no-cache');
            earlyNotModified.res.setHeader('Vary', 'Cookie');
            earlyNotModified.res.setHeader('ETag', etag);
            earlyNotModified.res.status(304).end();
            return { _responded304: true } as any;
          }
        }
        const payload = getSyncCachePayload<T>(cached);
        return { ...payload, backgroundRefreshing: started, _cacheMeta: { contentHash: cached.contentHash, isDiskWarm: Boolean(cached.isDiskWarm) } };
      }
      syncResponseCache.delete(cacheKey);
    }

    if (diskLoader) {
      const diskFlightKey = `${cacheKey}:disk`;
      let diskPromise = syncInFlight.get(diskFlightKey);
      if (!diskPromise) {
        diskPromise = diskLoader()
          .then((res) => {
            if (res) {
              const clean = { ...res };
              delete clean._isLive;
              const meta = setSyncCacheEntry(cacheKey, clean, true);
              return { clean, meta };
            }
            return null;
          })
          .finally(() => {
            syncInFlight.delete(diskFlightKey);
          });
        syncInFlight.set(diskFlightKey, diskPromise);
      }
      const diskRes = await diskPromise as { clean: any; meta: { contentHash: string; isDiskWarm: boolean } } | null;
      if (diskRes && diskRes.clean) {
        const started = triggerLiveRefresh();
        return { ...diskRes.clean, backgroundRefreshing: started, _cacheMeta: diskRes.meta };
      }
    }
  } else {
    syncResponseCache.delete(cacheKey);
  }

  const flightKey = `${cacheKey}:live`;
  const inFlight = syncInFlight.get(flightKey);
  if (inFlight) {
    return inFlight as Promise<T>;
  }

  const promise = liveLoader()
    .then((result) => {
      if (result) {
        const cleanResult = { ...result };
        const liveFlag = Boolean(cleanResult._isLive);
        delete cleanResult._isLive;
        const meta = liveFlag ? setSyncCacheEntry(cacheKey, cleanResult, false) : undefined;
        return { ...(cleanResult as T), _cacheMeta: meta };
      }
      return result;
    })
    .finally(() => {
      syncInFlight.delete(flightKey);
    });

  syncInFlight.set(flightKey, promise);
  return promise;
}

// =========================================================================
// AUTHENTICATION & AUTHORIZATION ENDPOINTS
// =========================================================================
const loginEmailFails = new Map<string, { count: number; resetAt: number }>();

function checkEmailLoginThrottle(emailLower: string): number {
  const entry = loginEmailFails.get(emailLower);
  const now = Date.now();
  if (!entry || entry.resetAt <= now) return 0;
  if (entry.count >= 15) return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
  return 0;
}

function recordEmailLoginFailure(emailLower: string): void {
  const now = Date.now();
  const entry = loginEmailFails.get(emailLower);
  if (!entry || entry.resetAt <= now) {
    loginEmailFails.set(emailLower, { count: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

app.post('/api/auth/login', authStrictLimiter, async (req: Request, res: Response) => {
  if (!isPasswordLoginAllowed()) {
    return res.status(403).json({
      success: false,
      error: 'La connexion par mot de passe est désactivée. Connectez-vous avec votre compte Google (@vilavi.tn).'
    });
  }
  try {
    const { email, password } = req.body || {};
    const emailLower = String(email || '').trim().toLowerCase();
    const cleanPassword = String(password || '').trim();

    if (!emailLower || !cleanPassword || !isKnownUser(emailLower)) {
      return res.status(401).json({ success: false, error: 'Email ou mot de passe incorrect' });
    }

    const retrySec = checkEmailLoginThrottle(emailLower);
    if (retrySec > 0) {
      res.setHeader('Retry-After', String(retrySec));
      return res.status(429).json({
        success: false,
        error: 'Trop de tentatives pour ce compte. Réessayez dans quelques minutes.'
      });
    }

    const authResult = await withFileLock(PASSWORDS_FILE, () => {
      const passwords = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
      passwordsCache = passwords;
      const stored = Object.prototype.hasOwnProperty.call(passwords, emailLower) ? passwords[emailLower] : undefined;

      if (stored) {
        if (stored.startsWith('scrypt:')) {
          return verifyScryptHash(cleanPassword, stored);
        }
        // Legacy SHA-256 verification + transparent migration to salted scrypt
        if (verifyLegacySha256(cleanPassword, stored)) {
          passwords[emailLower] = hashPasswordScrypt(cleanPassword);
          writeJsonFileAtomic(PASSWORDS_FILE, passwords);
          passwordsCache = { ...passwords };
          return true;
        }
        return false;
      }

      // Default password ONLY when no custom hash is stored for this user
      return cleanPassword.toLowerCase() === 'vilavi2026';
    });

    if (!authResult) {
      recordEmailLoginFailure(emailLower);
      return res.status(401).json({ success: false, error: 'Email ou mot de passe incorrect' });
    }

    loginEmailFails.delete(emailLower);
    setSessionCookie(req, res, emailLower);
    return res.json({ success: true, user: buildAuthUser(emailLower) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur de connexion';
    return res.status(500).json({ success: false, error: msg });
  }
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  clearSessionCookie(req, res);
  return res.json({ success: true });
});

const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
const GOOGLE_CLIENT_SECRET = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
const APP_URL_CONFIGURED = (process.env.APP_URL || '').trim().replace(/\/+$/, '');

function isGoogleOAuthConfigured(): boolean {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
}

function isPasswordLoginAllowed(): boolean {
  return !isGoogleOAuthConfigured() || process.env.ALLOW_PASSWORD_LOGIN === 'true';
}

function getGoogleRedirectUri(req: Request): string {
  if (/^https?:\/\/[^/\s]+/i.test(APP_URL_CONFIGURED)) {
    return `${APP_URL_CONFIGURED}/api/auth/google/callback`;
  }
  const proto = isRequestHttps(req) ? 'https' : 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}/api/auth/google/callback`;
}

function redirectWithAuthError(res: Response, message: string): void {
  res.redirect(302, `/?auth_error=${encodeURIComponent(message)}`);
}

app.get('/api/auth/google', authStrictLimiter, (req: Request, res: Response) => {
  if (!isGoogleOAuthConfigured()) {
    return redirectWithAuthError(res, 'La connexion Google (@vilavi.tn) n’est pas encore configurée sur le serveur.');
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const txToken = createGoogleOAuthTxToken(state, codeVerifier);
  setGoogleOAuthTxCookie(req, res, txToken);

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', GOOGLE_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', getGoogleRedirectUri(req));
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  const rawHint = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
  if (rawHint && rawHint.endsWith('@vilavi.tn')) {
    authUrl.searchParams.set('login_hint', rawHint);
  }

  return res.redirect(302, authUrl.toString());
});

app.get('/api/auth/google/callback', authStrictLimiter, async (req: Request, res: Response) => {
  clearGoogleOAuthTxCookie(req, res);

  if (!isGoogleOAuthConfigured()) {
    return redirectWithAuthError(res, 'Connexion Google non configurée sur le serveur.');
  }

  const errParam = typeof req.query.error === 'string' ? req.query.error.trim() : '';
  if (errParam) {
    const msg = errParam === 'access_denied'
      ? 'Connexion Google annulée.'
      : 'La connexion Google a échoué. Veuillez réessayer.';
    return redirectWithAuthError(res, msg);
  }

  const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const cookies = parseCookies(req.headers.cookie);
  const tx = verifyGoogleOAuthTxToken(cookies[GOOGLE_OAUTH_COOKIE_NAME] || '');

  if (!code || !state || !tx || !timingSafeEqualStr(state, tx.state)) {
    return redirectWithAuthError(res, 'Session de connexion Google expirée ou invalide. Veuillez réessayer.');
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: getGoogleRedirectUri(req),
        grant_type: 'authorization_code',
        code_verifier: tx.codeVerifier
      }).toString(),
      signal: AbortSignal.timeout(10000)
    });

    const tokenData = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    } | null;

    if (!tokenRes.ok || !tokenData?.access_token) {
      console.warn('[GoogleOAuth] Échec échange code token:', tokenRes.status, tokenData?.error || '');
      return redirectWithAuthError(res, 'Impossible de valider votre compte Google. Veuillez réessayer.');
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      signal: AbortSignal.timeout(10000)
    });
    const userInfo = (await userInfoRes.json().catch(() => null)) as {
      email?: string;
      email_verified?: boolean;
    } | null;

    if (!userInfoRes.ok || !userInfo?.email || userInfo.email_verified !== true) {
      return redirectWithAuthError(res, 'Votre adresse e-mail Google n’est pas vérifiée.');
    }

    const emailLower = userInfo.email.trim().toLowerCase();
    if (!isAllowedGoogleWorkspaceEmail(emailLower, isKnownUser)) {
      return redirectWithAuthError(
        res,
        `Le compte ${emailLower} n’est pas autorisé dans Eskiflow. Utilisez votre adresse professionnelle @vilavi.tn enregistrée.`
      );
    }

    setSessionCookie(req, res, emailLower, 'google');
    return res.redirect(302, '/');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[GoogleOAuth] Erreur callback:', msg);
    return redirectWithAuthError(res, 'Erreur réseau lors de la connexion Google. Veuillez réessayer.');
  }
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const googleOAuthEnabled = isGoogleOAuthConfigured();
  const passwordLoginEnabled = isPasswordLoginAllowed();
  const user = getAuthenticatedUserFromRequest(req);
  if (!user) {
    return res.json({ authenticated: false, user: null, googleOAuthEnabled, passwordLoginEnabled });
  }
  return res.json({ authenticated: true, user, googleOAuthEnabled, passwordLoginEnabled });
});

app.post('/api/auth/magic-token', authStrictLimiter, requireAuth, requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const { email } = req.body || {};
  const emailLower = String(email || '').trim().toLowerCase();
  if (!emailLower || !isKnownUser(emailLower)) {
    return res.status(400).json({ success: false, error: 'Utilisateur inconnu ou non autorisé' });
  }
  const token = createMagicToken(emailLower);
  return res.json({ success: true, token });
});

app.post('/api/auth/token-login', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const { token } = req.body || {};
    const verified = verifyMagicToken(String(token || '').trim());
    if (!verified || !isKnownUser(verified.email)) {
      return res.status(401).json({ success: false, error: 'Lien de connexion invalide, expiré ou déjà utilisé' });
    }
    if (verified.nonce) {
      await consumeMagicNonce(verified.nonce, verified.exp);
    }
    setSessionCookie(req, res, verified.email);
    return res.json({ success: true, user: buildAuthUser(verified.email) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur de validation du lien';
    return res.status(500).json({ success: false, error: msg });
  }
});

app.get('/api/auth/passwords-status', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const passwords = getCachedPasswords();
  const customEmails = Object.keys(passwords).filter((k) => Boolean(passwords[k]));
  return res.json({ customEmails });
});

app.post('/api/auth/set-password', authStrictLimiter, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email, newPassword, currentPassword } = req.body || {};
    if (hasForbiddenKeys(req.body)) {
      return res.status(400).json({ success: false, error: 'Requête invalide' });
    }
    const targetEmail = String(email || req.authUser?.email || '').trim().toLowerCase();
    if (!targetEmail || targetEmail === '__proto__' || targetEmail === 'constructor' || targetEmail === 'prototype') {
      return res.status(400).json({ success: false, error: 'Email invalide' });
    }
    if (!req.authUser!.isAdmin && targetEmail !== req.authUser!.email) {
      return res.status(403).json({ success: false, error: 'Permission refusée' });
    }
    if (!isKnownUser(targetEmail)) {
      if (!req.authUser!.isAdmin || !targetEmail.includes('@')) {
        return res.status(400).json({ success: false, error: 'Utilisateur inconnu' });
      }
      await withFileLock(PERMISSIONS_FILE, () => {
        const currentPerms = readJsonFile<Record<string, any>>(PERMISSIONS_FILE, {});
        if (!Object.prototype.hasOwnProperty.call(currentPerms, targetEmail)) {
          currentPerms[targetEmail] = {
            allowedModules: ['pOverview', 'pFrigos'],
            allowedTeamEmails: [targetEmail],
            isGlobalManager: false
          };
          writeJsonFileAtomic(PERMISSIONS_FILE, currentPerms);
        }
        permissionsCache = undefined;
      });
      scheduleRemoteAuthSync();
    }
    if (typeof newPassword !== 'string' || newPassword.trim().length < 6) {
      return res.status(400).json({ success: false, error: 'Le mot de passe doit contenir au moins 6 caractères' });
    }

    const existingPasswords = getCachedPasswords();
    const existingHash = Object.prototype.hasOwnProperty.call(existingPasswords, targetEmail) ? existingPasswords[targetEmail] : undefined;
    if (!req.authUser!.isAdmin && existingHash) {
      const curPwd = typeof currentPassword === 'string' ? currentPassword.trim() : '';
      const validCurrent = existingHash.startsWith('scrypt:')
        ? verifyScryptHash(curPwd, existingHash)
        : verifyLegacySha256(curPwd, existingHash);
      if (!curPwd || !validCurrent) {
        return res.status(401).json({ success: false, error: 'Mot de passe actuel requis ou incorrect' });
      }
    }

    const hashed = hashPasswordScrypt(newPassword.trim());
    await withFileLock(PASSWORDS_FILE, () => {
      const passwords = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
      passwords[targetEmail] = hashed;
      writeJsonFileAtomic(PASSWORDS_FILE, passwords);
      passwordsCache = { ...passwords };
    });

    await bumpUserTokenVersion(targetEmail);
    scheduleRemoteAuthSync();
    if (targetEmail === req.authUser!.email) {
      setSessionCookie(req, res, targetEmail);
    }

    return res.json({
      success: true,
      email: targetEmail,
      user: targetEmail === req.authUser!.email ? buildAuthUser(targetEmail) : undefined
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur lors de la mise à jour du mot de passe';
    return res.status(500).json({ success: false, error: msg });
  }
});

app.post('/api/auth/reset-password', authStrictLimiter, requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email } = req.body || {};
    if (hasForbiddenKeys(req.body)) {
      return res.status(400).json({ success: false, error: 'Requête invalide' });
    }
    const targetEmail = String(email || '').trim().toLowerCase();
    if (!targetEmail || targetEmail === '__proto__' || targetEmail === 'constructor' || targetEmail === 'prototype') {
      return res.status(400).json({ success: false, error: 'Email requis' });
    }

    await withFileLock(PASSWORDS_FILE, () => {
      const passwords = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
      delete passwords[targetEmail];
      writeJsonFileAtomic(PASSWORDS_FILE, passwords);
      passwordsCache = { ...passwords };
    });

    await bumpUserTokenVersion(targetEmail);
    scheduleRemoteAuthSync();
    return res.json({ success: true, email: targetEmail });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur réinitialisation mot de passe';
    return res.status(500).json({ success: false, error: msg });
  }
});

// CDZ Permissions (Admin uniquement — les collaborateurs utilisent /api/auth/me)
app.get('/api/auth/cdz-permissions', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.json({ permissions: getEffectivePermissions() });
});

app.post('/api/auth/cdz-permissions', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { permissions } = req.body || {};
    if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions) || hasForbiddenKeys(req.body)) {
      return res.status(400).json({ success: false, error: 'Permissions invalides' });
    }
    await withFileLock(PERMISSIONS_FILE, () => {
      writeJsonFileAtomic(PERMISSIONS_FILE, permissions);
      permissionsCache = undefined;
    });
    scheduleRemoteAuthSync();
    return res.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur sauvegarde permissions';
    return res.status(500).json({ success: false, error: msg });
  }
});

// Managers List (Admin uniquement)
app.get('/api/auth/managers', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.json({ managers: managersCache !== undefined ? managersCache : readJsonFile<ManagerUser[] | null>(MANAGERS_FILE, null) });
});

app.post('/api/auth/managers', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { managers } = req.body || {};
    if (!Array.isArray(managers) || hasForbiddenKeys(req.body)) {
      return res.status(400).json({ success: false, error: 'Liste de managers invalide' });
    }
    for (const m of managers) {
      if (!m || typeof m !== 'object' || typeof m.email !== 'string' || !m.email.includes('@')) {
        return res.status(400).json({ success: false, error: 'Entrée manager invalide' });
      }
    }
    await withFileLock(MANAGERS_FILE, () => {
      writeJsonFileAtomic(MANAGERS_FILE, managers);
      managersCache = [...managers];
    });
    scheduleRemoteAuthSync();
    return res.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur sauvegarde managers';
    return res.status(500).json({ success: false, error: msg });
  }
});

// Persistance & Sauvegarde/Restauration des accès et codes personnalisés (Admin uniquement)
type AuthPersistenceMode = 'upstash' | 'gist' | 'disk' | 'ephemeral';
let lastRemoteSyncAt: string | null = null;
let lastRemoteSyncError: string | null = null;
let remoteSyncChain: Promise<void> = Promise.resolve();

function buildAuthBackupPayload() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    passwords: readJsonFile<Record<string, string>>(PASSWORDS_FILE, {}),
    permissions: readJsonFile<Record<string, CdzPermissions>>(PERMISSIONS_FILE, {}),
    managers: readJsonFile<ManagerUser[] | null>(MANAGERS_FILE, null),
    tokenVersions: readJsonFile<Record<string, number>>(TOKEN_VERSIONS_FILE, {}),
    config: readJsonFile<Record<string, unknown>>(CONFIG_FILE, {})
  };
}

function getAuthPersistenceMode(): AuthPersistenceMode {
  if ((process.env.UPSTASH_REDIS_REST_URL || '').trim() && (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim()) {
    return 'upstash';
  }
  if ((process.env.AUTH_PERSIST_GIST_ID || '').trim() && ((process.env.AUTH_PERSIST_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '').trim())) {
    return 'gist';
  }
  const defaultLocalDir = path.resolve(__dirname, 'data');
  if (path.resolve(DATA_DIR) !== defaultLocalDir) {
    return 'disk';
  }
  return 'ephemeral';
}

function applyAuthBackupPayload(payload: any): { restoredPasswords: number; restoredUsers: number } {
  let restoredPasswords = 0;
  let restoredUsers = 0;

  if (payload.passwords && typeof payload.passwords === 'object' && !Array.isArray(payload.passwords)) {
    const current = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
    const merged: Record<string, string> = { ...current };
    for (const [k, v] of Object.entries(payload.passwords)) {
      const em = String(k || '').trim().toLowerCase();
      if (!em || em === '__proto__' || em === 'constructor' || em === 'prototype') continue;
      if (typeof v === 'string' && v.trim()) {
        merged[em] = v.trim();
        restoredPasswords++;
      }
    }
    writeJsonFileAtomic(PASSWORDS_FILE, merged);
    passwordsCache = { ...merged };
  }

  if (payload.permissions && typeof payload.permissions === 'object' && !Array.isArray(payload.permissions)) {
    const current = readJsonFile<Record<string, CdzPermissions>>(PERMISSIONS_FILE, {});
    const merged: Record<string, CdzPermissions> = { ...current };
    for (const [k, v] of Object.entries(payload.permissions)) {
      const em = String(k || '').trim().toLowerCase();
      if (!em || em === '__proto__' || em === 'constructor' || em === 'prototype') continue;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        merged[em] = v as CdzPermissions;
        restoredUsers++;
      }
    }
    writeJsonFileAtomic(PERMISSIONS_FILE, merged);
    permissionsCache = undefined;
  }

  if (Array.isArray(payload.managers) && payload.managers.length > 0) {
    const validManagers = payload.managers.filter(
      (m: any) => m && typeof m === 'object' && typeof m.email === 'string' && m.email.includes('@')
    );
    if (validManagers.length > 0) {
      writeJsonFileAtomic(MANAGERS_FILE, validManagers);
      managersCache = [...validManagers];
    }
  }

  if (payload.tokenVersions && typeof payload.tokenVersions === 'object' && !Array.isArray(payload.tokenVersions)) {
    const current = readJsonFile<Record<string, number>>(TOKEN_VERSIONS_FILE, {});
    const merged: Record<string, number> = { ...current };
    for (const [k, v] of Object.entries(payload.tokenVersions)) {
      const em = String(k || '').trim().toLowerCase();
      if (!em || em === '__proto__' || em === 'constructor' || em === 'prototype') continue;
      if (typeof v === 'number' && Number.isFinite(v)) {
        merged[em] = Math.max(merged[em] || 1, v);
      }
    }
    writeJsonFileAtomic(TOKEN_VERSIONS_FILE, merged);
    tokenVersionsCache = { ...merged };
  }

  if (payload.config && typeof payload.config === 'object' && !Array.isArray(payload.config)) {
    const current = readJsonFile<Record<string, unknown>>(CONFIG_FILE, {});
    writeJsonFileAtomic(CONFIG_FILE, { ...current, ...payload.config });
  }

  return { restoredPasswords, restoredUsers };
}

async function pushRemoteAuthStateNow(): Promise<void> {
  const mode = getAuthPersistenceMode();
  if (mode !== 'upstash' && mode !== 'gist') return;

  const snapshot = JSON.stringify(buildAuthBackupPayload());
  try {
    if (mode === 'upstash') {
      const baseUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
      const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
      const key = (process.env.AUTH_PERSIST_REDIS_KEY || 'eskiflow:auth_state:v1').trim();
      const resp = await fetch(`${baseUrl}/set/${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain; charset=utf-8'
        },
        body: snapshot,
        signal: AbortSignal.timeout(8000)
      });
      if (!resp.ok) {
        throw new Error(`Upstash HTTP ${resp.status}`);
      }
    } else if (mode === 'gist') {
      const gistId = (process.env.AUTH_PERSIST_GIST_ID || '').trim();
      const ghToken = (process.env.AUTH_PERSIST_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '').trim();
      const resp = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'Eskiflow-Auth-Persist'
        },
        body: JSON.stringify({
          files: {
            'eskiflow_auth_state.json': { content: snapshot }
          }
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (!resp.ok) {
        throw new Error(`GitHub Gist HTTP ${resp.status}`);
      }
    }
    lastRemoteSyncAt = new Date().toISOString();
    lastRemoteSyncError = null;
  } catch (err: unknown) {
    lastRemoteSyncError = err instanceof Error ? err.message : 'Erreur synchro cloud auth';
    console.warn('[AuthPersist] Erreur sauvegarde distante:', lastRemoteSyncError);
  }
}

function scheduleRemoteAuthSync(): void {
  const mode = getAuthPersistenceMode();
  if (mode !== 'upstash' && mode !== 'gist') return;
  remoteSyncChain = remoteSyncChain.then(() => pushRemoteAuthStateNow(), () => pushRemoteAuthStateNow());
}

async function hydrateRemoteAuthState(): Promise<void> {
  const mode = getAuthPersistenceMode();
  if (mode !== 'upstash' && mode !== 'gist') return;

  try {
    let rawJson = '';
    if (mode === 'upstash') {
      const baseUrl = (process.env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
      const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
      const key = (process.env.AUTH_PERSIST_REDIS_KEY || 'eskiflow:auth_state:v1').trim();
      const resp = await fetch(`${baseUrl}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000)
      });
      if (!resp.ok) throw new Error(`Upstash HTTP ${resp.status}`);
      const data = await resp.json() as { result?: unknown };
      if (typeof data?.result === 'string') rawJson = data.result;
    } else if (mode === 'gist') {
      const gistId = (process.env.AUTH_PERSIST_GIST_ID || '').trim();
      const ghToken = (process.env.AUTH_PERSIST_GITHUB_TOKEN || process.env.GITHUB_TOKEN || '').trim();
      const resp = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Eskiflow-Auth-Persist'
        },
        signal: AbortSignal.timeout(8000)
      });
      if (!resp.ok) throw new Error(`GitHub Gist HTTP ${resp.status}`);
      const gist = await resp.json() as { files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }> };
      const fileEntry = gist?.files?.['eskiflow_auth_state.json'];
      if (fileEntry) {
        if (fileEntry.truncated && fileEntry.raw_url) {
          const rawResp = await fetch(fileEntry.raw_url, {
            headers: { Authorization: `Bearer ${ghToken}` },
            signal: AbortSignal.timeout(8000)
          });
          if (rawResp.ok) rawJson = await rawResp.text();
        } else if (typeof fileEntry.content === 'string') {
          rawJson = fileEntry.content;
        }
      }
    }

    if (!rawJson) return;
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || hasForbiddenKeys(parsed)) return;
    const res = applyAuthBackupPayload(parsed);
    lastRemoteSyncAt = new Date().toISOString();
    lastRemoteSyncError = null;
    console.log(`[AuthPersist] État restauré depuis ${mode} (${res.restoredPasswords} mots de passe, ${res.restoredUsers} profils)`);
  } catch (err: unknown) {
    lastRemoteSyncError = err instanceof Error ? err.message : 'Erreur lecture cloud auth';
    console.warn('[AuthPersist] Impossible de restaurer depuis le cloud:', lastRemoteSyncError);
  }
}

app.get('/api/auth/persistence-status', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  const passwords = getCachedPasswords();
  const perms = readJsonFile<Record<string, any>>(PERMISSIONS_FILE, {});
  return res.json({
    mode: getAuthPersistenceMode(),
    dataDir: DATA_DIR,
    customPasswordsCount: Object.keys(passwords).filter((k) => Boolean(passwords[k])).length,
    savedUsersCount: Object.keys(perms).length,
    lastRemoteSyncAt,
    lastRemoteSyncError
  });
});

app.get('/api/auth/backup', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.json(buildAuthBackupPayload());
});

app.post('/api/auth/restore', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const payload = req.body;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload) || hasForbiddenKeys(payload)) {
      return res.status(400).json({ success: false, error: 'Fichier de sauvegarde invalide' });
    }
    const result = await withFileLock(PASSWORDS_FILE, () => applyAuthBackupPayload(payload));
    await pushRemoteAuthStateNow();
    return res.json({
      success: true,
      restoredPasswords: result.restoredPasswords,
      restoredUsers: result.restoredUsers
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur restauration sauvegarde';
    return res.status(500).json({ success: false, error: msg });
  }
});

// =========================================================================
// TASK NORMALIZATION & WEBHOOK MERGE HELPERS
// =========================================================================
function buildNormalizedTask(r: any, idx: number, clientsIndex: Record<string, any>, keys: {
  kId: string | null;
  kClientCode: string | null;
  kTitre: string | null;
  kDesc: string | null;
  kEcheance: string | null;
  kStatut: string | null;
  kDemandeur: string | null;
  kDateReal: string | null;
  kRealPar: string | null;
  kDateCrea: string | null;
  kSuperviseur: string | null;
}, todayUtcMs: number): Record<string, any> {
  const rawCode = keys.kClientCode ? r[keys.kClientCode] : '';
  const code = cleCode(rawCode);
  const unpadded = code.replace(/^0+/, '');
  const c = (code && clientsIndex[code]) || (unpadded && clientsIndex[unpadded]) || {};
  const isMatched = Boolean((code && clientsIndex[code]) || (unpadded && clientsIndex[unpadded]));

  const rawStatut = String((keys.kStatut ? r[keys.kStatut] : '') || '').trim();
  let statutStr = rawStatut;
  if (/^termin/i.test(rawStatut)) statutStr = 'Terminée';
  else if (/^en att/i.test(rawStatut)) statutStr = 'En attente';
  else if (/^en ret/i.test(rawStatut)) statutStr = 'En retard';
  const isDone = /^termin/i.test(statutStr) || /fait/i.test(statutStr);

  const echeanceIso = isoDate(keys.kEcheance ? r[keys.kEcheance] : '');
  const dateRealIso = isoDate(keys.kDateReal ? r[keys.kDateReal] : '');

  const eUtcMs = isoToUtcMs(echeanceIso);
  const realUtcMs = isoToUtcMs(dateRealIso);
  const isLate = !isDone && eUtcMs !== null && eUtcMs < todayUtcMs;
  const etat = isDone ? 'Terminée' : isLate ? 'En retard' : 'En attente';
  const chef = c.chef || String(r['chef'] || r['nom_chef_zone'] || '— Non rattaché —').trim();
  const ecart = isDone && realUtcMs !== null && eUtcMs !== null ? Math.round((realUtcMs - eUtcMs) / 864e5) : null;

  return {
    id: String((keys.kId ? r[keys.kId] : '') || `TK-${100 + idx}`).trim(),
    code: code || String(rawCode || '').trim(),
    titre: String((keys.kTitre ? r[keys.kTitre] : '') || 'Tâche commerciale').trim(),
    desc: String((keys.kDesc ? r[keys.kDesc] : '') || ''),
    echeance: echeanceIso,
    statut: statutStr || etat,
    demandeur: String((keys.kDemandeur ? r[keys.kDemandeur] : '') || '').trim(),
    dateReal: dateRealIso,
    realisePar: String((keys.kRealPar ? r[keys.kRealPar] : '') || '').trim(),
    dateCreation: isoDate(keys.kDateCrea ? r[keys.kDateCrea] : ''),
    trouve: isMatched,
    chef: chef || '— Non rattaché —',
    superviseur: String((keys.kSuperviseur ? r[keys.kSuperviseur] : '') || '').trim(),
    cdr: c.cdr || String(r['cdr'] || r['des_delegation'] || '').trim(),
    repr: c.repr || String(r['repr'] || r['nom_rep'] || '').trim(),
    clientNom: c.nom || String(r['client_nom'] || r['raison_social'] || code).trim(),
    ca25: c.ca25 || num(r['ca_2025'] || 0),
    ca26: c.ca26 || num(r['ca_2026'] || 0),
    dateInsc: c.dateInsc || '',
    inscrit: Boolean(c.inscrit),
    lat: c.lat || num(r['latitude'] || r['lat'] || 0),
    lng: c.lng || num(r['longitude'] || r['lng'] || 0),
    clientStatut: c.statut || String(r['client_statut'] || '').trim(),
    habillage: c.habillage || String(r['habillage'] || '').trim(),
    nbrFrz: c.nbrFrz || 0,
    activite: c.activite || '',
    routing: c.routing || '',
    gsm: c.gsm || '',
    done: isDone,
    late: isLate,
    etat,
    ecart
  };
}

const WEBHOOK_PRESERVE_WINDOW_MS = 24 * 60 * 60 * 1000;

function mergeSyncTasksWithWebhook(syncedTasks: any[], existingTasks: any[], syncStartedAt: number): any[] {
  const now = Date.now();
  const webhookById = new Map<string, any>();
  for (const et of existingTasks) {
    if (et && et.id && typeof et._webhookUpdatedAt === 'number') {
      webhookById.set(String(et.id), et);
    }
  }
  if (webhookById.size === 0) return syncedTasks;

  const syncedIds = new Set<string>();
  const merged = syncedTasks.map((st) => {
    const id = String(st.id);
    syncedIds.add(id);
    const wh = webhookById.get(id);
    // Preserve webhook task if updated during or shortly before this sync (e.g. Google Sheet export lag)
    if (wh && (wh._webhookUpdatedAt >= syncStartedAt - 5 * 60 * 1000)) {
      return { ...st, ...wh };
    }
    return st;
  });

  // Preserve recent webhook-created tasks not yet reflected in Drive Sheet export
  for (const [id, wh] of webhookById.entries()) {
    if (!syncedIds.has(id) && now - wh._webhookUpdatedAt < WEBHOOK_PRESERVE_WINDOW_MS) {
      merged.unshift(wh);
    }
  }
  return merged;
}

// =========================================================================
// PARALLEL DATA SYNC BUILDERS (LIVE + INSTANT DISK CACHE WARMUP)
// =========================================================================
async function loadVisitesPayload(clientsFileId: string, forceRefresh: boolean, diskOnly: boolean) {
  const majStr = formatMajDate();

  const fetchVisitesRaw = async (): Promise<{ rawVisiteData: any[][]; visiteSourceUsed: string; isLiveVisites: boolean }> => {
    let rawVisiteData: any[][] = [];
    let visiteSourceUsed = '';
    let isLiveVisites = false;

    if (!diskOnly) {
      try {
        const visiteBuffer = await downloadDriveFileBuffer(CONFIG_DRIVE.VISITES_FILE_ID, CONFIG_DRIVE.VISITES_GID);
        const headSample = visiteBuffer.subarray(0, 300).toString('utf-8');
        const isCsv = !headSample.startsWith('PK') && (headSample.includes('ID_Visite') || headSample.includes('CODE_CLIENT') || headSample.includes(',') || headSample.includes(';'));
        if (isCsv) {
          rawVisiteData = parseCsvMatrix(visiteBuffer.toString('utf-8'));
          visiteSourceUsed = `Google Sheet CSV (${CONFIG_DRIVE.VISITES_FILE_ID} - gid=${CONFIG_DRIVE.VISITES_GID})`;
          isLiveVisites = rawVisiteData.length >= 2;
          if (isLiveVisites) {
            try {
              writeFileAtomic(VISITES_CACHE_CSV, visiteBuffer);
            } catch {}
          }
          await yieldToEventLoop();
        } else {
          await withXlsxParseLock(async () => {
            const visWb = XLSX.read(visiteBuffer, { type: 'buffer', ...XLSX_READ_OPTS });
            const visSheetName = visWb.SheetNames.find((s) => s.toLowerCase().includes('visite')) || visWb.SheetNames[0];
            const visSheet = visWb.Sheets[visSheetName];
            if (visSheet) {
              rawVisiteData = XLSX.utils.sheet_to_json(visSheet, { header: 1 });
              visiteSourceUsed = `Google Sheet (${CONFIG_DRIVE.VISITES_FILE_ID} - gid=${CONFIG_DRIVE.VISITES_GID})`;
              isLiveVisites = rawVisiteData.length >= 2;
              try {
                writeFileAtomic(VISITES_CACHE_CSV, XLSX.utils.sheet_to_csv(visSheet));
              } catch {}
            }
            await yieldToEventLoop();
          });
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn('Erreur lecture Drive Visite Client, repli cache local:', msg);
      }
    }

    if (rawVisiteData.length < 2) {
      try {
        const cachedBuf = readDriveCacheFile(VISITES_CACHE_CSV);
        if (cachedBuf) {
          const parsed = parseCsvMatrix(cachedBuf.toString('utf-8'));
          if (parsed.length >= 2) {
            rawVisiteData = parsed;
            visiteSourceUsed = 'Cache local Visites Clients';
          }
        }
      } catch {}
    }

    if (rawVisiteData.length < 2 && fs.existsSync(VISITES_SAMPLE_XLSX)) {
      try {
        await withXlsxParseLock(() => {
          const sampleWb = XLSX.readFile(VISITES_SAMPLE_XLSX, XLSX_READ_OPTS);
          const sampleSheetName = sampleWb.SheetNames.find((s) => s.toLowerCase().includes('visite')) || sampleWb.SheetNames[0];
          const sampleSheet = sampleWb.Sheets[sampleSheetName];
          if (sampleSheet) {
            rawVisiteData = XLSX.utils.sheet_to_json(sampleSheet, { header: 1 });
            visiteSourceUsed = 'Cache serveur Visites Clients (repli)';
          }
        });
      } catch {}
    }

    return { rawVisiteData, visiteSourceUsed, isLiveVisites };
  };

  const [clientsRes, visitesRawRes] = await Promise.all([
    loadClientsIndex(clientsFileId, forceRefresh, diskOnly),
    fetchVisitesRaw()
  ]);

  const { clientsIndex, sourceUsed: clientsSourceUsed } = clientsRes;
  const { rawVisiteData, visiteSourceUsed, isLiveVisites } = visitesRawRes;

  const seenCodes = new Set<string>();
  const uniqueClients: any[] = [];
  Object.values(clientsIndex).forEach((c: any) => {
    if (c && c.code && !seenCodes.has(c.code)) {
      seenCodes.add(c.code);
      uniqueClients.push({
        code: c.code,
        nom: c.nom,
        chef: c.chef,
        superviseur: c.chef,
        cdr: c.cdr,
        repr: c.repr,
        codeRep: c.codeRep || '',
        activite: c.activite || '',
        classe: c.classe || '',
        statut: c.statut || '',
        ca25: c.ca25 || 0,
        ca26: c.ca26 || 0,
        nbrFrz: c.nbrFrz || 0,
        routing: c.routing || '',
        dateDernFact: c.dateDernFact || '',
        lat: c.lat || 0,
        lng: c.lng || 0,
        gsm: c.gsm || ''
      });
    }
  });

  const visites: any[] = [];
  if (rawVisiteData.length >= 2) {
    const vHeads = (rawVisiteData[0] || []).map(norm);
    const vColIdx = buildHeaderIndex(vHeads);
    const vColAt = (name: string | null) => (name && vColIdx[name] !== undefined ? vColIdx[name] : -1);

    const iId = vColAt(findCol(vHeads, 'id_visite', 'id'));
    const iDate = vColAt(findCol(vHeads, 'date_visite', 'date'));
    const iPos = vColAt(findCol(vHeads, 'position_pointage', 'position', 'pointage', 'gps'));
    const iCode = vColAt(findCol(vHeads, 'code_client', 'client_code', 'code'));
    const iStatutGps = vColAt(findCol(vHeads, 'statut_gps', 'statut'));
    const iVisiteur = vColAt(findCol(vHeads, 'visiteur', 'email', 'utilisateur'));

    for (let rIdx = 1; rIdx < rawVisiteData.length; rIdx++) {
      const r = rawVisiteData[rIdx];
      if (!isNonEmptyRow(r)) continue;
      const rawCode = iCode >= 0 ? r[iCode] : '';
      const code = cleCode(rawCode);
      const rawId = iId >= 0 ? r[iId] : '';
      if (!code && !rawId) continue;

      const unpadded = code.replace(/^0+/, '');
      const cl = (code && clientsIndex[code]) || (unpadded && clientsIndex[unpadded]) || {};
      const posRaw = String((iPos >= 0 ? r[iPos] : '') || '').trim();
      const statutGpsRaw = String((iStatutGps >= 0 ? r[iStatutGps] : '') || '').trim();

      let statutGps: 'Sur site' | 'Hors zone' | 'Non spécifié' = 'Non spécifié';
      if (/sur\s*site/i.test(statutGpsRaw) || /sur\s*site/i.test(posRaw)) {
        statutGps = 'Sur site';
      } else if (/hors\s*zone/i.test(statutGpsRaw) || /hors\s*zone/i.test(posRaw)) {
        statutGps = 'Hors zone';
      }

      let lat: number | undefined;
      let lng: number | undefined;
      let hasCoords = false;
      const mCoords = posRaw.match(/(-?\d{1,3}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)/);
      if (mCoords) {
        const pLat = parseFloat(mCoords[1].replace(',', '.'));
        const pLng = parseFloat(mCoords[2].replace(',', '.'));
        if (
          !isNaN(pLat) && !isNaN(pLng) &&
          !(Math.abs(pLat) < 0.0001 && Math.abs(pLng) < 0.0001) &&
          Math.abs(pLat) <= 90 && Math.abs(pLng) <= 180
        ) {
          lat = pLat;
          lng = pLng;
          hasCoords = true;
        }
      }

      const visiteurEmail = String((iVisiteur >= 0 ? r[iVisiteur] : '') || '').trim().toLowerCase();
      const visiteurNom = visiteurEmail
        ? visiteurEmail.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())
        : 'Non renseigné';

      visites.push({
        id: String(rawId || `VIS-${rIdx}`),
        date: isoDate(iDate >= 0 ? r[iDate] : ''),
        codeClient: code || String(rawCode || '').trim(),
        clientNom: cl.nom || code || 'Client inconnu',
        activite: cl.activite || '',
        gsm: cl.gsm || '',
        positionRaw: posRaw,
        statutGps,
        hasCoords,
        lat,
        lng,
        visiteurEmail,
        visiteurNom
      });
    }
    rawVisiteData.length = 0;
  }

  return {
    _isLive: isLiveVisites && Object.keys(clientsIndex).length > 0,
    success: true,
    type: 'visites',
    source: `${clientsSourceUsed || 'Base Clients'} + ${visiteSourceUsed}`,
    totalVisites: visites.length,
    totalClients: uniqueClients.length,
    maj: majStr,
    visites,
    clients: uniqueClients
  };
}

async function loadOverviewPayload(tasksFileId: string, clientsFileId: string, forceRefresh: boolean, diskOnly: boolean) {
  const syncStartedAt = Date.now();
  const majStr = formatMajDate();
  const startTasks = Date.now();

  const fetchTasksRaw = async () => {
    let taskErrorMsg: string | null = null;
    let rawTaskData: any[][] = [];
    let taskSourceUsed = '';
    let isLiveTasks = false;

    if (!diskOnly) {
      try {
        const taskBuffer = await downloadDriveFileBuffer(tasksFileId, CONFIG_DRIVE.TASKS_GID);
        const headSample = taskBuffer.subarray(0, 200).toString('utf-8');
        const isCsv = !headSample.startsWith('PK') && (headSample.includes('ID_Tache') || headSample.includes(',') || headSample.includes(';'));
        if (isCsv) {
          rawTaskData = parseCsvMatrix(taskBuffer.toString('utf-8'));
          taskSourceUsed = `Google Sheet CSV (${tasksFileId})`;
          isLiveTasks = rawTaskData.length >= 2;
          if (isLiveTasks) {
            try {
              writeFileAtomic(TASKS_CACHE_CSV, taskBuffer);
            } catch {}
          }
          await yieldToEventLoop();
        } else {
          await withXlsxParseLock(async () => {
            const taskWb = XLSX.read(taskBuffer, { type: 'buffer', ...XLSX_READ_OPTS });
            const taskSheetName = taskWb.SheetNames.find((s) => s.toLowerCase().includes('tach')) || taskWb.SheetNames[0];
            const taskSheet = taskWb.Sheets[taskSheetName];
            if (taskSheet) {
              rawTaskData = XLSX.utils.sheet_to_json(taskSheet, { header: 1 });
              taskSourceUsed = `Google Sheet (${tasksFileId} - ${taskSheetName})`;
              isLiveTasks = rawTaskData.length >= 2;
              if (isLiveTasks) {
                try {
                  writeFileAtomic(TASKS_CACHE_CSV, XLSX.utils.sheet_to_csv(taskSheet));
                } catch {}
              }
            }
            await yieldToEventLoop();
          });
        }
      } catch (err: unknown) {
        taskErrorMsg = err instanceof Error ? err.message : String(err);
        console.warn('Erreur lecture Drive pour tâches, repli cache local:', taskErrorMsg);
      }
    }

    return { rawTaskData, taskSourceUsed, isLiveTasks, taskErrorMsg };
  };

  const [clientsRes, tasksRawRes] = await Promise.all([
    loadClientsIndex(clientsFileId, forceRefresh, diskOnly),
    fetchTasksRaw()
  ]);

  const { clientsIndex, clientErrorMsg, durationMs: clientsDurationMs } = clientsRes;
  let { rawTaskData, taskSourceUsed } = tasksRawRes;
  const { isLiveTasks, taskErrorMsg } = tasksRawRes;

  if (!diskOnly) {
    const clientsCount = Object.keys(clientsIndex).length;
    if (clientsCount > 0) {
      await logSyncEvent('clients', {
        status: 'SUCCESS',
        records: clientsCount,
        durationMs: clientsDurationMs,
        sourceUsed: `Google Drive (${clientsFileId})`,
        fileId: clientsFileId
      });
    } else {
      await logSyncEvent('clients', {
        status: 'ERROR',
        records: 0,
        durationMs: clientsDurationMs,
        error: clientErrorMsg || 'Aucun client lu depuis Google Drive ni depuis le cache',
        fileId: clientsFileId
      });
    }
  }

  // Repli sur tasks.json persisté si Google Drive inaccessible ou en préchargement disque
  if (rawTaskData.length < 2 && fs.existsSync(TASKS_FILE)) {
    try {
      const savedData = readJsonFile<{ tasks: any[]; maj?: string } | any[]>(TASKS_FILE, []);
      const persistedList = Array.isArray(savedData) ? savedData : (savedData.tasks || []);
      if (persistedList.length > 0) {
        if (!diskOnly) {
          await logSyncEvent('tasks', {
            status: 'SUCCESS',
            records: persistedList.length,
            matchedCount: persistedList.filter((t: any) => t.trouve).length,
            durationMs: Date.now() - startTasks,
            sourceUsed: 'Cache local Tasks JSON (repli)',
            fileId: tasksFileId
          });
        }
        return {
          _isLive: false,
          success: true,
          type: 'tasks',
          fileId: tasksFileId,
          source: 'Base Tâches Serveur synchronisée',
          total: persistedList.length,
          matchedCount: persistedList.filter((t: any) => t.trouve).length,
          clientsCount: Object.keys(clientsIndex).length,
          maj: (!Array.isArray(savedData) && savedData.maj) ? savedData.maj : majStr,
          tasks: persistedList
        };
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn('Erreur lecture TASKS_FILE:', msg);
    }
  }

  // Repli sur cache disque local (DRIVE_CACHE_DIR puis server_data/)
  if (rawTaskData.length < 2) {
    try {
      const cachedBuf = readDriveCacheFile(TASKS_CACHE_CSV);
      if (cachedBuf) {
        const parsed = parseCsvMatrix(cachedBuf.toString('utf-8'));
        if (parsed.length >= 2) {
          rawTaskData = parsed;
          taskSourceUsed = `Cache local (${path.basename(TASKS_CACHE_CSV)})`;
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`Erreur lecture ${TASKS_CACHE_CSV}:`, msg);
    }
  }

  const now = new Date();
  const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  let tasks: any[] = [];
  if (rawTaskData.length >= 2) {
    const tHeads = (rawTaskData[0] || []).map(norm);
    const keys = {
      kId: findCol(tHeads, 'id_tache', 'id'),
      kClientCode: findCol(tHeads, 'code_client', 'client_code', 'code'),
      kTitre: findCol(tHeads, 'titre_tache', 'titre', 'tache'),
      kDesc: findCol(tHeads, 'description', 'desc'),
      kEcheance: findCol(tHeads, 'date_echeance', 'echeance'),
      kStatut: findCol(tHeads, 'statut', 'etat'),
      kDemandeur: findCol(tHeads, 'demandeur'),
      kDateReal: findCol(tHeads, 'date_realisation', 'realisee_le'),
      kRealPar: findCol(tHeads, 'realise_par', 'par'),
      kDateCrea: findCol(tHeads, 'date_creation', 'creation'),
      kSuperviseur: findCol(tHeads, 'superviseur', 'nom_sup')
    };

    for (let rIdx = 1; rIdx < rawTaskData.length; rIdx++) {
      const r = rawTaskData[rIdx];
      if (!isNonEmptyRow(r)) continue;
      const o: Record<string, any> = {};
      for (let i = 0; i < tHeads.length; i++) {
        if (tHeads[i]) o[tHeads[i]] = r[i];
      }
      tasks.push(buildNormalizedTask(o, rIdx - 1, clientsIndex, keys, todayUtcMs));
    }
    rawTaskData.length = 0;
  }

  if (tasks.length > 0) {
    tasks = await withFileLock(TASKS_FILE, () => {
      const saved = readJsonFile<{ tasks: any[]; maj?: string } | any[]>(TASKS_FILE, []);
      const existingTasks: any[] = Array.isArray(saved) ? saved : (saved.tasks || []);
      const merged = mergeSyncTasksWithWebhook(tasks, existingTasks, syncStartedAt);
      if (isLiveTasks || !fs.existsSync(TASKS_FILE)) {
        writeJsonFileAtomic(TASKS_FILE, { tasks: merged, maj: majStr });
      }
      return merged;
    });

    if (!diskOnly) {
      const matchedCount = tasks.filter((t) => t.trouve).length;
      await logSyncEvent('tasks', {
        status: 'SUCCESS',
        records: tasks.length,
        matchedCount,
        durationMs: Date.now() - startTasks,
        sourceUsed: taskSourceUsed,
        fileId: tasksFileId
      });
    }
  } else if (!diskOnly) {
    await logSyncEvent('tasks', {
      status: 'ERROR',
      records: 0,
      durationMs: Date.now() - startTasks,
      error: taskErrorMsg || 'Aucune tâche valide trouvée',
      fileId: tasksFileId
    });
  }

  return {
    _isLive: isLiveTasks,
    success: true,
    type: 'tasks',
    fileId: tasksFileId,
    source: taskSourceUsed,
    total: tasks.length,
    matchedCount: tasks.filter((t) => t.trouve).length,
    clientsCount: Object.keys(clientsIndex).length,
    maj: majStr,
    tasks
  };
}

interface FrigoMouvementEntry {
  date: string;
  heure?: string;
  serial: string;
  codeClient: string;
  nomClient: string;
}

interface FrigoMouvementWithSort extends FrigoMouvementEntry {
  sortTs: number;
}

interface FrigosMouvementsPayload {
  _isLive?: boolean;
  success: true;
  type: 'frigos-mouvements';
  fileId: string;
  sheet: string;
  source: string;
  total: number;
  maj: string;
  bySerial: Record<string, FrigoMouvementEntry[]>;
}

/**
 * Parse a movement date (Excel serial with optional fractional time, Date, or string)
 * into ISO date (`YYYY-MM-DD`), optional `HH:MM` time, and numeric `sortTs` (ms UTC).
 */
function parseFrigoMouvementDate(v: unknown): { date: string; heure?: string; sortTs: number } {
  if (v === null || v === undefined || v === '') {
    return { date: '', sortTs: 0 };
  }

  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 60000) {
    const date = isoDate(v);
    if (!date) return { date: '', sortTs: 0 };
    const sortTs = Math.round((v - 25569) * 86400 * 1000);
    const dt = new Date(sortTs);
    const hh = dt.getUTCHours();
    const mm = dt.getUTCMinutes();
    const ss = dt.getUTCSeconds();
    if (hh !== 0 || mm !== 0 || ss !== 0) {
      return {
        date,
        heure: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
        sortTs
      };
    }
    return { date, sortTs };
  }

  if (v instanceof Date) {
    if (isNaN(v.getTime())) return { date: '', sortTs: 0 };
    const date = isoDate(v);
    if (!date) return { date: '', sortTs: 0 };
    const sortTs = v.getTime();
    const hh = v.getUTCHours();
    const mm = v.getUTCMinutes();
    const ss = v.getUTCSeconds();
    if (hh !== 0 || mm !== 0 || ss !== 0) {
      return {
        date,
        heure: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
        sortTs
      };
    }
    return { date, sortTs };
  }

  const date = isoDate(v);
  if (!date) return { date: '', sortTs: 0 };
  const baseMs = isoToUtcMs(date) ?? 0;
  const str = String(v).trim();
  const timeMatch = str.match(/(?:[T\s])(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (timeMatch) {
    const hh = parseInt(timeMatch[1], 10);
    const mm = parseInt(timeMatch[2], 10);
    const ss = timeMatch[3] ? parseInt(timeMatch[3], 10) : 0;
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && ss >= 0 && ss <= 59) {
      return {
        date,
        heure: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
        sortTs: baseMs + (hh * 3600 + mm * 60 + ss) * 1000
      };
    }
  }

  return { date, sortTs: baseMs };
}

/**
 * Parse FREEZER_LIV matrix rows into `bySerial` indexed arrays sorted newest-first without retaining `sortTs`.
 */
async function parseFrigosMouvementsRows(
  rawData: any[][]
): Promise<{ bySerial: Record<string, FrigoMouvementEntry[]>; total: number }> {
  const headers = (rawData[0] || []).map(norm);
  const colIdx = buildHeaderIndex(headers);
  const colAt = (name: string | null) => (name && colIdx[name] !== undefined ? colIdx[name] : -1);

  const iDate = colAt(findCol(headers, 'date_mvt', 'date_mouvement', 'date'));
  const iSerial = colAt(findCol(headers, 'serialnumber', ...FRZ_CHAMPS.serial));
  const iCodeClient = colAt(findCol(headers, 'code_client', ...FRZ_CHAMPS.codeClient));
  const iNomClient = colAt(findCol(headers, 'nom_client', ...FRZ_CHAMPS.nomClient));

  const bySerialTmp: Record<string, FrigoMouvementWithSort[]> = Object.create(null);
  let total = 0;

  for (let r = 1; r < rawData.length; r++) {
    if (r % 2500 === 0) await yieldToEventLoop();
    const row = rawData[r];
    if (!isNonEmptyRow(row)) continue;

    const serialRaw = iSerial >= 0 ? row[iSerial] : row[1];
    const serial = String(serialRaw == null ? '' : serialRaw).trim();
    if (!serial) continue;

    const parsedDate = parseFrigoMouvementDate(iDate >= 0 ? row[iDate] : row[0]);
    const codeClient = iCodeClient >= 0 ? cleCode(row[iCodeClient]) : '';
    const nomRaw = iNomClient >= 0 ? row[iNomClient] : '';
    const nomClient = nomRaw == null ? '' : String(nomRaw).trim();

    const entry: FrigoMouvementWithSort = {
      date: parsedDate.date,
      serial,
      codeClient,
      nomClient,
      sortTs: parsedDate.sortTs
    };
    if (parsedDate.heure) {
      entry.heure = parsedDate.heure;
    }

    if (!bySerialTmp[serial]) {
      bySerialTmp[serial] = [];
    }
    bySerialTmp[serial].push(entry);
    total++;
  }

  const bySerial: Record<string, FrigoMouvementEntry[]> = Object.create(null);
  const serialKeys = Object.keys(bySerialTmp);
  for (let i = 0; i < serialKeys.length; i++) {
    if (i > 0 && i % 2500 === 0) await yieldToEventLoop();
    const key = serialKeys[i];
    const list = bySerialTmp[key];
    list.sort((a, b) => b.sortTs - a.sortTs);
    bySerial[key] = list.map(({ sortTs: _sortTs, ...clean }) => clean);
    delete bySerialTmp[key];
  }

  return { bySerial, total };
}

function isFrigoSerialAuthorizedForUser(
  serial: string,
  frigos: Array<Record<string, any>>,
  authUser: AuthUser
): boolean {
  if (authUser.isAdmin || authUser.isGlobalManager) return true;
  const targetSerial = String(serial || '').trim();
  if (!targetSerial) return false;
  return frigos.some((f) => {
    if (!f || String(f.serial || '').trim() !== targetSerial) return false;
    return isRecordAuthorizedForUser(
      {
        chefZone: f.chefZone,
        superviseur: f.superviseur,
        emailCdz: f.emailCdz,
        emailSup: f.emailSup,
        repr: f.nomRep
      },
      authUser
    );
  });
}

async function loadFrigosMouvementsPayload(
  fileId: string,
  sheetParam: string,
  diskOnly: boolean
): Promise<FrigosMouvementsPayload | null> {
  const majStr = formatMajDate();
  let buffer: Buffer | null = null;
  let isLiveMouvements = false;

  if (!diskOnly) {
    try {
      buffer = await downloadDriveFileBuffer(fileId);
      if (buffer && buffer.length > 1000) {
        isLiveMouvements = true;
        try {
          writeFileAtomic(FRIGOS_MOUVEMENTS_CACHE_XLSX, buffer);
        } catch {}
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('Erreur download Drive mouvements frigos, essai du cache local:', msg);
    }
  }

  if (!buffer) {
    buffer = readDriveCacheFile(FRIGOS_MOUVEMENTS_CACHE_XLSX);
  }

  if (!buffer) {
    if (diskOnly) return null;
    throw new Error('Impossible de télécharger le fichier des mouvements frigos.');
  }

  let bufToParse: Buffer | null = buffer;
  buffer = null;

  const { targetSheetName, bySerial, total } = await withXlsxParseLock(async () => {
    const workbook = XLSX.read(bufToParse!, { type: 'buffer', ...XLSX_READ_OPTS });
    bufToParse = null;
    const sheetNames = workbook.SheetNames;
    let resolvedSheetName = sheetNames.find((s) => s.toLowerCase().trim() === sheetParam.toLowerCase().trim());
    if (!resolvedSheetName) {
      resolvedSheetName = sheetNames.find(
        (s) => s.toLowerCase().includes('freezer_liv') || s.toLowerCase().includes('liv') || s.toLowerCase().includes('mvt')
      );
    }
    if (!resolvedSheetName) resolvedSheetName = sheetNames[0];

    const sheet = workbook.Sheets[resolvedSheetName];
    if (!sheet) {
      const notFoundErr = new Error(`Feuille '${sheetParam}' introuvable dans le classeur.`) as Error & { statusCode?: number };
      notFoundErr.statusCode = 404;
      throw notFoundErr;
    }

    const rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    if (!rawData || rawData.length < 2) {
      const emptyErr = new Error('La feuille ne contient aucune ligne.') as Error & { statusCode?: number };
      emptyErr.statusCode = 400;
      throw emptyErr;
    }

    const parsed = await parseFrigosMouvementsRows(rawData);
    rawData.length = 0;

    return { targetSheetName: resolvedSheetName, bySerial: parsed.bySerial, total: parsed.total };
  });

  return {
    _isLive: isLiveMouvements,
    success: true,
    type: 'frigos-mouvements',
    fileId,
    sheet: targetSheetName,
    source: isLiveMouvements
      ? `Google Drive (${fileId} - ${targetSheetName})`
      : `Cache local Mouvements Frigos (${targetSheetName})`,
    total,
    maj: majStr,
    bySerial
  };
}

const INVENTAIRE_EXT_KEYS = [
  { key: 'vitre', candidates: ['vitre'] },
  { key: 'cles', candidates: ['cles', 'cle'] },
  { key: 'roues', candidates: ['roues', 'roue'] },
  { key: 'carrosserie', candidates: ['carrosserie'] },
  { key: 'poignees', candidates: ['poignees', 'poignee'] },
  { key: 'cacheMoteur', candidates: ['cache_moteur', 'cachemoteur'] },
  { key: 'afficheur', candidates: ['afficheur'] },
  { key: 'led', candidates: ['led'] }
] as const;

const INVENTAIRE_INT_KEYS = [
  { key: 'compresseur', candidates: ['compresseur'] },
  { key: 'bouchage', candidates: ['bouchage'] },
  { key: 'transformateur', candidates: ['transformateur'] },
  { key: 'cable', candidates: ['cable'] },
  { key: 'fuite', candidates: ['fuite'] },
  { key: 'thermostat', candidates: ['thermostat'] },
  { key: 'panneElec', candidates: ['panne_elec', 'panne_electrique'] }
] as const;

const INVENTAIRE_SPARE_PARTS: ReadonlyArray<{
  key: string;
  label: string;
  group: 'ext' | 'int';
}> = [
  { key: 'vitre', label: 'Vitre', group: 'ext' },
  { key: 'cles', label: 'Clés', group: 'ext' },
  { key: 'roues', label: 'Roues', group: 'ext' },
  { key: 'carrosserie', label: 'Carrosserie', group: 'ext' },
  { key: 'poignees', label: 'Poignées', group: 'ext' },
  { key: 'cacheMoteur', label: 'Cache Moteur', group: 'ext' },
  { key: 'afficheur', label: 'Afficheur', group: 'ext' },
  { key: 'led', label: 'LED', group: 'ext' },
  { key: 'compresseur', label: 'Compresseur', group: 'int' },
  { key: 'transformateur', label: 'Transformateur', group: 'int' },
  { key: 'cable', label: 'Câble', group: 'int' },
  { key: 'thermostat', label: 'Thermostat', group: 'int' }
];

async function parseFrigosInventaireRows(rawData: any[][]) {
  const headers = (rawData[0] || []).map(norm);
  const colIdx = buildHeaderIndex(headers);
  const colAt = (name: string | null) => (name && colIdx[name] !== undefined ? colIdx[name] : -1);

  const iId = colAt(findCol(headers, 'id_inventaire', 'id'));
  const iDate = colAt(findCol(headers, 'date_inventaire', 'date'));
  const iUser = colAt(findCol(headers, 'utilisateur', 'user', 'email'));
  const iDepot = colAt(findCol(headers, 'depot', 'zone'));
  const iSerial = colAt(findCol(headers, 'numero_serie', 'serialnumber', 'serial', 'n_serie'));
  const iHabillage = colAt(findCol(headers, 'habillage', 'habilliage', 'marque'));
  const iImage = colAt(findCol(headers, 'image', 'photo'));
  const iStatut = colAt(findCol(headers, 'statut', 'etat'));

  const extCols = INVENTAIRE_EXT_KEYS.map((f) => ({ key: f.key, col: colAt(findCol(headers, ...f.candidates)) }));
  const intCols = INVENTAIRE_INT_KEYS.map((f) => ({ key: f.key, col: colAt(findCol(headers, ...f.candidates)) }));

  const itemsWithSort: Array<{ sortTs: number; item: Record<string, any> }> = [];
  for (let rIdx = 1; rIdx < rawData.length; rIdx++) {
    if (rIdx % 2500 === 0) await yieldToEventLoop();
    const row = rawData[rIdx];
    if (!isNonEmptyRow(row)) continue;

    const serial = String(iSerial >= 0 && row[iSerial] != null ? row[iSerial] : '').trim();
    const id = String(iId >= 0 && row[iId] != null ? row[iId] : '').trim() || `INV-${rIdx}`;
    if (!serial && !id) continue;

    const parsedDate = parseFrigoMouvementDate(iDate >= 0 ? row[iDate] : '');
    const utilisateur = String(iUser >= 0 && row[iUser] != null ? row[iUser] : '').trim().toLowerCase();
    const depot = String(iDepot >= 0 && row[iDepot] != null ? row[iDepot] : '').trim().toUpperCase();
    const habillage = String(iHabillage >= 0 && row[iHabillage] != null ? row[iHabillage] : '').trim();
    const image = String(iImage >= 0 && row[iImage] != null ? row[iImage] : '').trim();
    const statut = String(iStatut >= 0 && row[iStatut] != null ? row[iStatut] : '').trim();

    let nbPlanifier = 0;
    let nbUrgent = 0;
    let nbNonReparable = 0;
    let nbBonEtat = 0;
    let nbNeuf = 0;

    const normDiag = (v: unknown) =>
      String(v == null ? '' : v)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();

    const isBonOuNeufDiag = (d: string) => d === 'en bon etat' || d === 'bon etat' || d === 'neuf';

    const tallyDiag = (val: string) => {
      const d = normDiag(val);
      if (!d) return;
      if (d === 'non reparable' || d.includes('non reparable')) {
        nbNonReparable++;
      } else if (d.includes('urgent')) {
        nbUrgent++;
      } else if (d.includes('planifier')) {
        nbPlanifier++;
      } else if (isBonOuNeufDiag(d)) {
        nbBonEtat++;
        if (d === 'neuf') nbNeuf++;
      }
    };

    const diagExterne: Record<string, string> = {};
    for (const fc of extCols) {
      const val = String(fc.col >= 0 && row[fc.col] != null ? row[fc.col] : '').trim();
      diagExterne[fc.key] = val;
      tallyDiag(val);
    }

    const diagInterne: Record<string, string> = {};
    for (const fc of intCols) {
      const val = String(fc.col >= 0 && row[fc.col] != null ? row[fc.col] : '').trim();
      diagInterne[fc.key] = val;
      tallyDiag(val);
    }

    // Formule AppSheet Critique_OK & Statut_Frigo
    const fuiteNorm = normDiag(diagInterne.fuite);
    const compNorm = normDiag(diagInterne.compresseur);
    const bouchNorm = normDiag(diagInterne.bouchage);
    const critiqueOk =
      isBonOuNeufDiag(fuiteNorm) &&
      !compNorm.includes('non reparable') &&
      !bouchNorm.includes('non reparable');

    let statutFrigo: 'Neuf' | 'Disponible' | 'À réparer' | 'Irréparable' | 'Ferraille';
    if (nbNeuf === 15) statutFrigo = 'Neuf';
    else if (nbNonReparable === 15) statutFrigo = 'Ferraille';
    else if (nbBonEtat === 15) statutFrigo = 'Disponible';
    else if (critiqueOk) statutFrigo = 'À réparer';
    else if (nbBonEtat === 0) statutFrigo = 'Ferraille';
    else statutFrigo = 'Irréparable';

    const piecesRechange: Array<{ key: string; label: string; etat: 'Neuf' | 'En bon état' }> = [];
    if (statutFrigo === 'Irréparable') {
      for (const part of INVENTAIRE_SPARE_PARTS) {
        const rawPart = part.group === 'ext' ? diagExterne[part.key] : diagInterne[part.key];
        const dPart = normDiag(rawPart);
        if (dPart === 'neuf') {
          piecesRechange.push({ key: part.key, label: part.label, etat: 'Neuf' });
        } else if (dPart === 'en bon etat' || dPart === 'bon etat') {
          piecesRechange.push({ key: part.key, label: part.label, etat: 'En bon état' });
        }
      }
    }

    const statutLow = statut.toLowerCase();
    let etatGlobal: 'Bon état' | 'À planifier' | 'Urgent' | 'Non réparable' = 'Bon état';
    if (statutLow.includes('irréparable') || statutLow.includes('irreparable') || statutLow.includes('ferraille') || nbNonReparable > 0) {
      etatGlobal = 'Non réparable';
    } else if (nbUrgent > 0) {
      etatGlobal = 'Urgent';
    } else if (nbPlanifier > 0 || statutLow.includes('réparer') || statutLow.includes('reparer')) {
      etatGlobal = 'À planifier';
    }

    const item: Record<string, any> = {
      id,
      date: parsedDate.date,
      utilisateur,
      depot,
      serial,
      habillage,
      image,
      statut,
      statutFrigo,
      critiqueOk,
      piecesRechange,
      diagExterne,
      diagInterne,
      nbPlanifier,
      nbUrgent,
      nbNonReparable,
      nbBonEtat,
      nbNeuf,
      etatGlobal
    };
    if (parsedDate.heure) item.heure = parsedDate.heure;

    itemsWithSort.push({ sortTs: parsedDate.sortTs, item });
  }

  itemsWithSort.sort((a, b) => b.sortTs - a.sortTs);
  return itemsWithSort.map((entry) => entry.item);
}

async function loadFrigosInventairePayload(fileId: string, sheetParam: string, diskOnly: boolean) {
  const majStr = formatMajDate();
  let buffer: Buffer | null = null;
  let isLiveInventaire = false;
  let isCsvSource = false;

  if (!diskOnly) {
    try {
      const useCsvGid = sheetParam.toLowerCase().trim() === CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET.toLowerCase()
        ? CONFIG_DRIVE.FRIGOS_INVENTAIRE_GID
        : undefined;
      buffer = await downloadDriveFileBuffer(fileId, useCsvGid);
      if (buffer && buffer.length > 500) {
        isLiveInventaire = true;
        const head = buffer.subarray(0, 220).toString('utf-8');
        isCsvSource = !head.startsWith('PK') && (head.includes('ID_Inventaire') || head.includes('Numero_Serie') || head.includes(','));
        try {
          writeFileAtomic(isCsvSource ? FRIGOS_INVENTAIRE_CACHE_CSV : FRIGOS_INVENTAIRE_CACHE_XLSX, buffer);
        } catch {}
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('Erreur download Drive inventaire frigos, essai du cache local:', msg);
    }
  }

  if (!buffer) {
    const csvBuf = readDriveCacheFile(FRIGOS_INVENTAIRE_CACHE_CSV);
    if (csvBuf) {
      buffer = csvBuf;
      isCsvSource = true;
    } else {
      const xlsxBuf = readDriveCacheFile(FRIGOS_INVENTAIRE_CACHE_XLSX);
      if (xlsxBuf) {
        buffer = xlsxBuf;
        isCsvSource = false;
      }
    }
  }

  if (!buffer) {
    if (diskOnly) return null;
    throw new Error("Impossible de télécharger le fichier d'inventaire frigos.");
  }

  let bufToParse: Buffer | null = buffer;
  buffer = null;

  const { targetSheetName, items } = isCsvSource
    ? await (async () => {
        const csvText = bufToParse!.toString('utf-8');
        bufToParse = null;
        const rawData = parseCsvMatrix(csvText);
        if (!rawData || rawData.length < 2) {
          const emptyErr = new Error('La feuille inventaire CSV ne contient aucune ligne.') as Error & { statusCode?: number };
          emptyErr.statusCode = 400;
          throw emptyErr;
        }
        const parsedItems = await parseFrigosInventaireRows(rawData);
        rawData.length = 0;
        return { targetSheetName: `${sheetParam} (CSV)`, items: parsedItems };
      })()
    : await withXlsxParseLock(async () => {
        const workbook = XLSX.read(bufToParse!, { type: 'buffer', ...XLSX_READ_OPTS });
        bufToParse = null;
        const sheetNames = workbook.SheetNames;
        let resolvedSheetName = sheetNames.find((s) => s.toLowerCase().trim() === sheetParam.toLowerCase().trim());
        if (!resolvedSheetName) {
          resolvedSheetName = sheetNames.find((s) => s.toLowerCase().includes('inventaire frz') || s.toLowerCase().includes('inventaire'));
        }
        if (!resolvedSheetName) resolvedSheetName = sheetNames[0];

        const sheet = workbook.Sheets[resolvedSheetName];
        if (!sheet) {
          const notFoundErr = new Error(`Feuille '${sheetParam}' introuvable dans le classeur.`) as Error & { statusCode?: number };
          notFoundErr.statusCode = 404;
          throw notFoundErr;
        }

        const rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
        if (!rawData || rawData.length < 2) {
          const emptyErr = new Error('La feuille inventaire ne contient aucune ligne.') as Error & { statusCode?: number };
          emptyErr.statusCode = 400;
          throw emptyErr;
        }

        const parsedItems = await parseFrigosInventaireRows(rawData);
        rawData.length = 0;

        return { targetSheetName: resolvedSheetName, items: parsedItems };
      });

  return {
    _isLive: isLiveInventaire,
    success: true,
    type: 'inventaire',
    fileId,
    sheet: targetSheetName,
    maj: majStr,
    source: isLiveInventaire
      ? `Google Drive (${fileId} - ${targetSheetName})`
      : `Cache local Inventaire Frigos (${targetSheetName})`,
    total: items.length,
    items
  };
}

async function loadFrigosPayload(fileId: string, sheetParam: string, diskOnly: boolean) {
  const startFrigos = Date.now();
  const majStr = formatMajDate();
  let buffer: Buffer | null = null;
  let isLiveFrigos = false;

  if (!diskOnly) {
    try {
      buffer = await downloadDriveFileBuffer(fileId);
      if (buffer && buffer.length > 10000) {
        isLiveFrigos = true;
        try {
          writeFileAtomic(FRIGOS_CACHE_XLSX, buffer);
        } catch {}
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('Erreur download Drive frigos, essai du cache local:', msg);
    }
  }

  if (!buffer) {
    buffer = readDriveCacheFile(FRIGOS_CACHE_XLSX);
  }

  if (!buffer) {
    if (diskOnly) return null;
    throw new Error('Impossible de télécharger le fichier des frigos.');
  }

  let bufToParse: Buffer | null = buffer;
  buffer = null;

  const { targetSheetName, frigos } = await withXlsxParseLock(async () => {
    const workbook = XLSX.read(bufToParse!, { type: 'buffer', ...XLSX_READ_OPTS });
    bufToParse = null;
    const sheetNames = workbook.SheetNames;
    let resolvedSheetName = sheetNames.find((s) => s.toLowerCase().trim() === sheetParam.toLowerCase());
    if (!resolvedSheetName) {
      resolvedSheetName = sheetNames.find(
        (s) => s.toLowerCase().includes('freezer') || s.toLowerCase().includes('listing') || s.toLowerCase().includes('frigo')
      );
    }
    if (!resolvedSheetName) resolvedSheetName = sheetNames[0];

    const sheet = workbook.Sheets[resolvedSheetName];
    if (!sheet) {
      const notFoundErr = new Error(`Feuille '${sheetParam}' introuvable dans le classeur.`) as Error & { statusCode?: number };
      notFoundErr.statusCode = 404;
      throw notFoundErr;
    }

    const rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    if (!rawData || rawData.length < 2) {
      const emptyErr = new Error('La feuille ne contient aucune ligne.') as Error & { statusCode?: number };
      emptyErr.statusCode = 400;
      throw emptyErr;
    }

    const headers = (rawData[0] || []).map(norm);
    const colIdx = buildHeaderIndex(headers);
    const colAt = (name: string | null) => (name && colIdx[name] !== undefined ? colIdx[name] : -1);

    const fieldCols: Array<{ key: string; col: number; isDate: boolean; isCode: boolean }> = Object.keys(FRZ_CHAMPS).map((k) => ({
      key: k,
      col: colAt(findCol(headers, ...FRZ_CHAMPS[k])),
      isDate: k.toLowerCase().includes('date'),
      isCode: k === 'codeClient'
    }));
    const serialCol = fieldCols.find((f) => f.key === 'serial')?.col ?? -1;

    const iLat = colAt(findCol(headers, 'latitude', 'lat'));
    const iLng = colAt(findCol(headers, 'longitude', 'lng'));

    const parsedFrigos: any[] = [];
    for (let r = 1; r < rawData.length; r++) {
      if (r % 2500 === 0) await yieldToEventLoop();
      const row = rawData[r];
      if (!isNonEmptyRow(row)) continue;

      const serialRaw = serialCol >= 0 ? row[serialCol] : row[0];
      const serial = String(serialRaw == null ? '' : serialRaw).trim();
      if (!serial) continue;

      const item: Record<string, any> = { serial };
      for (let f = 0; f < fieldCols.length; f++) {
        const fc = fieldCols[f];
        const val = fc.col >= 0 ? row[fc.col] : '';
        if (fc.isDate) {
          item[fc.key] = isoDate(val);
        } else if (fc.isCode) {
          item[fc.key] = cleCode(val);
        } else {
          item[fc.key] = val == null ? '' : String(val).trim();
        }
      }

      item.score = item.score !== '' ? item.score : '—';
      item.nbScan = item.nbScan !== '' ? num(item.nbScan) : 0;

      const rawChef = String(item.chefZone || '').trim();
      const rawChefUpper = rawChef.toUpperCase();
      if (rawChefUpper.includes('BOUK') || rawChefUpper.includes('TARAK')) {
        item.chefZone = 'BOUKOTTAYA TAREK';
      } else if (rawChefUpper.includes('EZZAR')) {
        item.chefZone = 'EZZAR SAMI';
      } else if (rawChefUpper.includes('DABEGHI') || rawChefUpper.includes('DEBEGHI')) {
        item.chefZone = 'DABEGHI LOTFI';
      } else if (rawChefUpper.includes('JOUINI')) {
        item.chefZone = 'JOUINI MOHAMED';
      } else if (rawChefUpper.includes('HASNAOUI')) {
        item.chefZone = 'MOURAD HASNAOUI';
      } else if (rawChefUpper.includes('SOUDANI')) {
        item.chefZone = 'SOUDANI FAHMI';
      } else if (rawChefUpper.includes('CHOUCHENE')) {
        item.chefZone = 'CHOUCHENE ABDELMAJID';
      }

      let lat: number | undefined;
      let lng: number | undefined;
      if (iLat >= 0 && iLng >= 0 && row[iLat] && row[iLng]) {
        lat = num(row[iLat]);
        lng = num(row[iLng]);
      } else if (item.map) {
        const m = String(item.map).match(/(-?\d{1,3}[.,]\d+)\D+(-?\d{1,3}[.,]\d+)/);
        if (m) {
          lat = parseFloat(m[1].replace(',', '.'));
          lng = parseFloat(m[2].replace(',', '.'));
        }
      }

      if (lat && lng && lat !== 0 && lng !== 0 && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        item.lat = lat;
        item.lng = lng;
      }

      parsedFrigos.push(item);
    }
    rawData.length = 0;

    parsedFrigos.sort((a, b) => a.serial.localeCompare(b.serial, 'fr', { numeric: true }));
    return { targetSheetName: resolvedSheetName, frigos: parsedFrigos };
  });

  if (!diskOnly) {
    await logSyncEvent('frigos', {
      status: 'SUCCESS',
      records: frigos.length,
      durationMs: Date.now() - startFrigos,
      sourceUsed: isLiveFrigos
        ? `Google Drive (${fileId} - ${targetSheetName})`
        : `Cache local Frigos (repli - ${targetSheetName})`,
      fileId
    });
  }

  return {
    _isLive: isLiveFrigos,
    success: true,
    type: 'frigos',
    fileId,
    sheet: targetSheetName,
    total: frigos.length,
    maj: majStr,
    frigos
  };
}

// =========================================================================
// GOOGLE DRIVE SYNCHRONISATION ENDPOINT (AUTH + SERVER-SIDE RBAC)
// =========================================================================
app.get('/api/sync-drive', syncLimiter, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const type = String(req.query.type || 'frigos').trim();
  const forceRefresh = req.query.force === '1' || req.query.force === 'true';
  const majStr = formatMajDate();

  // Track base key for accurate error attribution
  const syncBaseKey: 'tasks' | 'frigos' | null =
    type === 'overview' || type === 'tasks' ? 'tasks' : type === 'frigos' ? 'frigos' : null;
  const opStart = Date.now();

  try {
    // Validate optional Drive ID query params strictly
    const queryFileId = req.query.fileId ? String(req.query.fileId).trim() : '';
    const queryClientsFileId = req.query.clientsFileId ? String(req.query.clientsFileId).trim() : '';
    const queryTasksFileId = req.query.tasksFileId ? String(req.query.tasksFileId).trim() : '';

    if (queryFileId && !isValidDriveId(queryFileId)) {
      return res.status(400).json({ success: false, error: 'Paramètre fileId invalide' });
    }
    if (queryClientsFileId && !isValidDriveId(queryClientsFileId)) {
      return res.status(400).json({ success: false, error: 'Paramètre clientsFileId invalide' });
    }
    if (queryTasksFileId && !isValidDriveId(queryTasksFileId)) {
      return res.status(400).json({ success: false, error: 'Paramètre tasksFileId invalide' });
    }

    if (!authUser.isAdmin && (queryFileId || queryClientsFileId || queryTasksFileId)) {
      return res.status(403).json({
        success: false,
        error: "Seul l'administrateur peut spécifier un fichier Drive personnalisé"
      });
    }

    // -------------------------------------------------------------
    // CAS 0 : VISITES CLIENTS CONFIDENTIELLES
    // -------------------------------------------------------------
    if (type === 'visites') {
      if (!authUser.canAccessVisites || !CONFIDENTIEL_VISITE_EMAILS.includes(authUser.email)) {
        return res.status(403).json({
          success: false,
          error: 'Accès confidentiel refusé'
        });
      }

      const savedConfig = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
      const clientsFileId = queryClientsFileId || (isValidDriveId(savedConfig.clientsFileId) ? savedConfig.clientsFileId : CONFIG_DRIVE.CLIENTS_FILE_ID);
      const cacheKey = `visites:${CONFIG_DRIVE.VISITES_FILE_ID}:${clientsFileId}`;

      const result = await withSyncCache(
        cacheKey,
        forceRefresh,
        () => loadVisitesPayload(clientsFileId, forceRefresh, false),
        () => loadVisitesPayload(clientsFileId, false, true),
        { req, res, authUser }
      );
      if (result._responded304) return;
      const cacheMeta = result._cacheMeta;
      const cleanResult = { ...result };
      delete cleanResult._cacheMeta;

      return sendSyncPayloadWithETag(req, res, cleanResult, authUser, cacheMeta);
    }

    // -------------------------------------------------------------
    // CAS 0B : INVENTAIRE FRIGOS (DIRECTEURS & SERVICE LOGISTIQUE)
    // -------------------------------------------------------------
    if (type === 'inventaire') {
      if (!authUser.isAdmin && !authUser.canAccessInventaire && !authUser.allowedModules.includes('pInventaire')) {
        return res.status(403).json({
          success: false,
          error: 'Accès réservé à la Direction et au Service Logistique'
        });
      }

      const fileId = queryFileId || CONFIG_DRIVE.FRIGOS_INVENTAIRE_FILE_ID;
      const sheetParam = String(req.query.sheet || CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET).trim();
      const cacheKey = `inventaire:${fileId}:${sheetParam}`;

      const result = await withSyncCache(
        cacheKey,
        forceRefresh,
        () => loadFrigosInventairePayload(fileId, sheetParam, false),
        () => loadFrigosInventairePayload(fileId, sheetParam, true).catch(() => null),
        { req, res, authUser }
      );
      if (result._responded304) return;
      const cacheMeta = result._cacheMeta;
      const cleanResult = { ...result };
      delete cleanResult._cacheMeta;

      return sendSyncPayloadWithETag(req, res, cleanResult, authUser, cacheMeta);
    }

    // -------------------------------------------------------------
    // CAS 1 : VUE D'ENSEMBLE (Tâches & Base Clients)
    // -------------------------------------------------------------
    if (type === 'overview' || type === 'tasks') {
      if (!authUser.isAdmin && !authUser.allowedModules.includes('pOverview')) {
        return res.status(403).json({ success: false, error: 'Accès non autorisé à ce module' });
      }

      const savedConfig = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
      const clientsFileId = queryClientsFileId || (isValidDriveId(savedConfig.clientsFileId) ? savedConfig.clientsFileId : CONFIG_DRIVE.CLIENTS_FILE_ID);
      const tasksFileId = queryTasksFileId || queryFileId || (isValidDriveId(savedConfig.tasksFileId) ? savedConfig.tasksFileId : CONFIG_DRIVE.TASKS_FILE_ID);
      const cacheKey = `overview:${tasksFileId}:${clientsFileId}`;

      const fullPayload = await withSyncCache(
        cacheKey,
        forceRefresh,
        () => loadOverviewPayload(tasksFileId, clientsFileId, forceRefresh, false),
        () => loadOverviewPayload(tasksFileId, clientsFileId, false, true),
        { req, res, authUser }
      );
      if (fullPayload._responded304) return;
      const cacheMeta = fullPayload._cacheMeta;
      const cleanFull = { ...fullPayload };
      delete cleanFull._cacheMeta;

      // Apply server-side RBAC filtering per authenticated user
      const allTasks: any[] = Array.isArray(cleanFull.tasks) ? cleanFull.tasks : [];
      const filteredTasks = (authUser.isAdmin || authUser.isGlobalManager)
        ? allTasks
        : allTasks.filter((t) => isRecordAuthorizedForUser({
            chefZone: t.chef,
            superviseur: t.superviseur,
            repr: t.repr,
            realisePar: t.realisePar,
            demandeur: t.demandeur
          }, authUser));

      return sendSyncPayloadWithETag(req, res, {
        ...cleanFull,
        total: filteredTasks.length,
        matchedCount: filteredTasks.filter((t) => t.trouve).length,
        tasks: filteredTasks
      }, authUser, (authUser.isAdmin || authUser.isGlobalManager) ? cacheMeta : undefined);
    }

    // -------------------------------------------------------------
    // CAS 2 : RÉALISATION (Ventes Sell-Out)
    // -------------------------------------------------------------
    if (type === 'realisation') {
      if (!authUser.isAdmin && !authUser.allowedModules.includes('pOverview')) {
        return res.status(403).json({ success: false, error: 'Accès non autorisé à ce module' });
      }
      const fileId = queryFileId || CONFIG_DRIVE.REALISATION_FILE_ID;
      const requestedYear = String(req.query.year || new Date().getFullYear()).trim();
      const cacheKey = `realisation:${fileId}:${requestedYear}`;

      const result = await withSyncCache(cacheKey, forceRefresh, async () => {
        const buffer = await downloadDriveFileBuffer(fileId);
        return await withXlsxParseLock(() => {
          const workbook = XLSX.read(buffer, { type: 'buffer', ...XLSX_READ_OPTS });
          const sheet = workbook.Sheets[workbook.SheetNames[0]];
          const rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

          const headers = (rawData[0] || []).map(norm);
          const colIdx = buildHeaderIndex(headers);
          const colAt = (name: string | null) => (name && colIdx[name] !== undefined ? colIdx[name] : -1);

          const iAnnee = colAt(findCol(headers, 'annee', 'exercice'));
          const iCode = colAt(findCol(headers, 'code_client', 'client_code', 'code'));
          const iNom = colAt(findCol(headers, 'nom_client', 'raison_social', 'nom'));
          const iHt = colAt(findCol(headers, 'total_ht', 'montant_ht', 'ht'));
          const iFac = colAt(findCol(headers, 'num_facture', 'facture', 'num_piece'));
          const iMois = colAt(findCol(headers, 'mois'));
          const iDate = colAt(findCol(headers, 'date_facture', 'date'));

          const FRENCH_MONTHS: Record<string, number> = {
            janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6,
            juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12
          };

          const agg: Record<string, number> = {};
          const noms: Record<string, string> = {};
          const shortYear = requestedYear.slice(-2);

          for (let rIdx = 1; rIdx < rawData.length; rIdx++) {
            const r = rawData[rIdx];
            if (!isNonEmptyRow(r)) continue;
            if (requestedYear !== 'all' && iAnnee >= 0 && r[iAnnee] != null) {
              const vA = String(r[iAnnee]).trim();
              if (vA && vA !== requestedYear && vA !== shortYear) continue;
            }
            const code = cleCode(iCode >= 0 ? r[iCode] : '');
            if (!code) continue;
            const nomVal = String(iNom >= 0 ? r[iNom] || '' : '').trim();
            if (nomVal) noms[code] = nomVal;

            let mois = 0;
            if (iMois >= 0 && r[iMois] != null) {
              const rawMois = norm(r[iMois]);
              mois = FRENCH_MONTHS[rawMois] || num(r[iMois]);
            } else if (iDate >= 0 && r[iDate]) {
              const iso = isoDate(r[iDate]);
              if (iso) mois = parseInt(iso.split('-')[1], 10) || 0;
            }

            const fac = String(iFac >= 0 ? r[iFac] || '' : '').trim().toUpperCase();
            const pref = fac.slice(0, 3) || 'FAC';
            const amount = iHt >= 0 ? num(r[iHt]) : 0;
            const key = `${code}|${mois}|${pref}`;
            agg[key] = (agg[key] || 0) + amount;
          }
          rawData.length = 0;

          const rows: [string, number, string, number][] = Object.keys(agg).map((k) => {
            const p = k.split('|');
            return [p[0], +p[1], p[2], Math.round(agg[k] * 1000) / 1000];
          });

          return {
            _isLive: true,
            success: true,
            type: 'realisation',
            fileId,
            year: requestedYear,
            maj: majStr,
            realisation: { rows, noms, maj: majStr }
          };
        });
      }, undefined, { req, res, authUser });
      if (result._responded304) return;
      const cacheMeta = result._cacheMeta;
      const cleanReal = { ...result };
      delete cleanReal._cacheMeta;

      if (!authUser.isAdmin && !authUser.isGlobalManager && cleanReal?.realisation) {
        const savedConfig = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
        const clientsFileId = isValidDriveId(savedConfig.clientsFileId) ? savedConfig.clientsFileId : CONFIG_DRIVE.CLIENTS_FILE_ID;
        const { clientsIndex } = await loadClientsIndex(clientsFileId, false, false);
        const allowedCodes = new Set<string>();
        const origRows: [string, number, string, number][] = Array.isArray(cleanReal.realisation.rows) ? cleanReal.realisation.rows : [];
        const filteredRows: [string, number, string, number][] = [];
        const origNoms: Record<string, string> = cleanReal.realisation.noms || {};
        const filteredNoms: Record<string, string> = {};

        for (let i = 0; i < origRows.length; i++) {
          const row = origRows[i];
          const code = cleCode(row[0]);
          const unpadded = code.replace(/^0+/, '');
          const cl = (code && clientsIndex[code]) || (unpadded && clientsIndex[unpadded]);
          if (cl && isRecordAuthorizedForUser({ chefZone: cl.chef, repr: cl.repr }, authUser)) {
            allowedCodes.add(row[0]);
            filteredRows.push(row);
          }
        }
        for (const code of allowedCodes) {
          if (origNoms[code]) filteredNoms[code] = origNoms[code];
        }
        return sendSyncPayloadWithETag(req, res, {
          ...cleanReal,
          realisation: {
            ...cleanReal.realisation,
            rows: filteredRows,
            noms: filteredNoms
          }
        }, authUser);
      }

      return sendSyncPayloadWithETag(req, res, cleanReal, authUser, cacheMeta);
    }

    // -------------------------------------------------------------
    // CAS 3 : PARC FRIGOS (FREEZER_LISTING)
    // -------------------------------------------------------------
    if (!authUser.isAdmin && !authUser.allowedModules.includes('pFrigos')) {
      return res.status(403).json({ success: false, error: 'Accès non autorisé à ce module' });
    }

    const fileId = queryFileId || CONFIG_DRIVE.FRIGOS_FILE_ID;
    const sheetParam = String(req.query.sheet || CONFIG_DRIVE.FRIGOS_SHEET).trim();
    const cacheKey = `frigos:${fileId}:${sheetParam}`;

    const fullFrigosPayload = await withSyncCache(
      cacheKey,
      forceRefresh,
      () => loadFrigosPayload(fileId, sheetParam, false),
      () => loadFrigosPayload(fileId, sheetParam, true).catch(() => null),
      { req, res, authUser }
    );
    if (fullFrigosPayload._responded304) return;
    const cacheMeta = fullFrigosPayload._cacheMeta;
    const cleanFrigosPayload = { ...fullFrigosPayload };
    delete cleanFrigosPayload._cacheMeta;

    const allFrigos: any[] = Array.isArray(cleanFrigosPayload.frigos) ? cleanFrigosPayload.frigos : [];
    const filteredFrigos = (authUser.isAdmin || authUser.isGlobalManager)
      ? allFrigos
      : allFrigos.filter((f) => isRecordAuthorizedForUser({
          chefZone: f.chefZone,
          superviseur: f.superviseur,
          emailCdz: f.emailCdz,
          emailSup: f.emailSup,
          repr: f.nomRep
        }, authUser));

    return sendSyncPayloadWithETag(req, res, {
      ...cleanFrigosPayload,
      total: filteredFrigos.length,
      frigos: filteredFrigos
    }, authUser, (authUser.isAdmin || authUser.isGlobalManager) ? cacheMeta : undefined);
  } catch (err: unknown) {
    const errObj = err as Error & { statusCode?: number };
    const message = errObj?.message || 'Erreur lors de la synchronisation Google Drive';
    if (syncBaseKey) {
      await logSyncEvent(syncBaseKey, {
        status: 'ERROR',
        records: 0,
        durationMs: Date.now() - opStart,
        error: message,
        fileId: String(req.query.fileId || req.query.tasksFileId || (syncBaseKey === 'tasks' ? CONFIG_DRIVE.TASKS_FILE_ID : CONFIG_DRIVE.FRIGOS_FILE_ID))
      });
    }
    const statusCode = errObj?.statusCode && errObj.statusCode >= 400 && errObj.statusCode < 600 ? errObj.statusCode : 500;
    return res.status(statusCode).json({
      success: false,
      error: message
    });
  }
});

// =========================================================================
// FRIGOS MOUVEMENTS HISTORY ENDPOINT (AUTH + RBAC PAR SERIAL)
// =========================================================================
app.get('/api/frigos/mouvements', syncLimiter, requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const authUser = req.authUser!;
  if (!authUser.isAdmin && !authUser.allowedModules.includes('pFrigos')) {
    return res.status(403).json({ success: false, error: 'Accès non autorisé à ce module' });
  }

  const serial = String(req.query.serial ?? '').trim();
  if (!serial) {
    return res.status(400).json({ success: false, error: 'Paramètre serial manquant' });
  }

  const forceRefresh = req.query.force === '1' || req.query.force === 'true';
  const queryFileId = req.query.fileId ? String(req.query.fileId).trim() : '';

  if (queryFileId && !isValidDriveId(queryFileId)) {
    return res.status(400).json({ success: false, error: 'Paramètre fileId invalide' });
  }
  if (queryFileId && !authUser.isAdmin) {
    return res.status(403).json({
      success: false,
      error: 'Seul l\'administrateur peut spécifier un fichier Drive personnalisé'
    });
  }

  try {
    if (!(authUser.isAdmin || authUser.isGlobalManager)) {
      const frigosFileId = CONFIG_DRIVE.FRIGOS_FILE_ID;
      const frigosSheet = CONFIG_DRIVE.FRIGOS_SHEET;
      const frigosCacheKey = `frigos:${frigosFileId}:${frigosSheet}`;
      const fullFrigosPayload = await withSyncCache(
        frigosCacheKey,
        false,
        () => loadFrigosPayload(frigosFileId, frigosSheet, false),
        () => loadFrigosPayload(frigosFileId, frigosSheet, true).catch(() => null)
      );
      const allFrigos: any[] = Array.isArray(fullFrigosPayload.frigos) ? fullFrigosPayload.frigos : [];
      if (!isFrigoSerialAuthorizedForUser(serial, allFrigos, authUser)) {
        return res.status(403).json({
          success: false,
          error: 'Accès non autorisé aux mouvements de ce frigo'
        });
      }
    }

    const mvtFileId = queryFileId || CONFIG_DRIVE.FRIGOS_MOUVEMENTS_FILE_ID;
    const mvtSheetParam = String(req.query.sheet || CONFIG_DRIVE.FRIGOS_MOUVEMENTS_SHEET).trim();
    const mvtCacheKey = `frigos-mouvements:${mvtFileId}:${mvtSheetParam}`;

    const mvtPayload = await withSyncCache(
      mvtCacheKey,
      forceRefresh,
      async () => {
        const loaded = await loadFrigosMouvementsPayload(mvtFileId, mvtSheetParam, false);
        if (!loaded) {
          throw new Error('Impossible de télécharger le fichier des mouvements frigos.');
        }
        return loaded;
      },
      () => loadFrigosMouvementsPayload(mvtFileId, mvtSheetParam, true).catch(() => null)
    );

    const bySerial = mvtPayload.bySerial || {};
    const mouvements = Object.prototype.hasOwnProperty.call(bySerial, serial) ? bySerial[serial] : [];

    return sendJsonCompressed(req, res, {
      success: true,
      serial,
      total: mouvements.length,
      maj: mvtPayload.maj,
      source: mvtPayload.source,
      backgroundRefreshing: Boolean(mvtPayload.backgroundRefreshing),
      mouvements
    });
  } catch (err: unknown) {
    const errObj = err as Error & { statusCode?: number };
    const message = errObj?.message || 'Erreur lors du chargement des mouvements du frigo';
    const statusCode = errObj?.statusCode && errObj.statusCode >= 400 && errObj.statusCode < 600 ? errObj.statusCode : 500;
    return res.status(statusCode).json({
      success: false,
      error: message
    });
  }
});

// =========================================================================
// SYNC STATUS & AUDIT LOG ENDPOINTS (ADMIN UNIQUEMENT)
// =========================================================================
app.get('/api/sync-status', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  try {
    const data = readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
    return res.json({ success: true, ...data });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur lecture statut';
    return res.status(500).json({ success: false, error: msg });
  }
});

app.get('/api/sync-status/download', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  try {
    const data = readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
    const jsonStr = JSON.stringify(data, null, 2);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="journal_synchronisation_eskiflow.json"');
    return res.send(jsonStr);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur téléchargement';
    return res.status(500).json({ success: false, error: msg });
  }
});

app.get('/api/sync-status/excel', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    if (pendingExcelPromise) {
      await pendingExcelPromise;
    }
    await writeSyncExcelNow();
    if (!fs.existsSync(SYNC_EXCEL_FILE)) {
      return res.status(404).json({
        error: 'Fichier Excel non encore généré. Attendez la prochaine synchronisation ou rechargez les données.'
      });
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="journal_synchro_eskiflow.xlsx"');
    return res.sendFile(SYNC_EXCEL_FILE);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur Excel';
    return res.status(500).json({ success: false, error: msg });
  }
});

// =========================================================================
// APPSHEET INTEGRATION ENDPOINTS
// =========================================================================
function verifyWebhookSecret(req: Request): { ok: true } | { ok: false; status: number; error: string } {
  const expected = (process.env.APPSHEET_WEBHOOK_SECRET || '').trim();
  if (!expected) {
    return { ok: false, status: 503, error: 'Webhook AppSheet désactivé : APPSHEET_WEBHOOK_SECRET non configuré.' };
  }

  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const headerSecret = String(req.headers['x-webhook-secret'] || req.headers['x-appsheet-secret'] || bearer || '').trim();
  if (!headerSecret || !timingSafeEqualStr(headerSecret, expected)) {
    return { ok: false, status: 401, error: 'Secret webhook invalide' };
  }
  return { ok: true };
}

app.post('/api/appsheet/webhook', webhookLimiter, async (req: Request, res: Response) => {
  try {
    const authCheck = verifyWebhookSecret(req);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ success: false, error: authCheck.error });
    }

    const payload = req.body;
    if (!payload || typeof payload !== 'object' || hasForbiddenKeys(payload)) {
      return res.status(400).json({ success: false, error: 'Payload AppSheet invalide' });
    }

    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray((payload as Record<string, unknown>).Rows)
      ? ((payload as Record<string, unknown>).Rows as unknown[])
      : [payload];

    if (rows.length === 0 || rows.length > 5000) {
      return res.status(400).json({ success: false, error: 'Nombre de lignes webhook invalide' });
    }

    const majStr = formatMajDate();
    const now = new Date();
    const nowMs = now.getTime();
    const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

    const { addedCount, updatedCount, sample } = await withFileLock(TASKS_FILE, () => {
      const saved = readJsonFile<{ tasks: any[]; maj?: string } | any[]>(TASKS_FILE, []);
      const existingTasks: any[] = Array.isArray(saved) ? [...saved] : [...(saved.tasks || [])];
      const taskIndexById = new Map<string, number>();
      for (let i = 0; i < existingTasks.length; i++) {
        const t = existingTasks[i];
        if (t && t.id && !taskIndexById.has(t.id)) {
          taskIndexById.set(t.id, i);
        }
      }

      const addedTasks: any[] = [];
      const addedIndexById = new Map<string, number>();
      let added = 0;
      let updated = 0;
      let firstValid: any = null;

      for (const rawRow of rows) {
        if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) continue;
        const r = rawRow as Record<string, any>;
        const tid = String(r.ID_Tache || r.id || r.Id || r.ID || '').trim();
        if (!tid || tid.length > 128) continue;

        const rawStatut = String(r.Statut || r.statut || 'En attente').trim();
        const isDone = /^termin/i.test(rawStatut) || /fait/i.test(rawStatut);
        const echeanceIso = isoDate(r.Date_Echeance || r.echeance);
        const dateRealIso = isoDate(r.Date_Realisation || r.dateReal);
        const eUtcMs = isoToUtcMs(echeanceIso);
        const realUtcMs = isoToUtcMs(dateRealIso);
        const isLate = !isDone && eUtcMs !== null && eUtcMs < todayUtcMs;
        const etat = isDone ? 'Terminée' : isLate ? 'En retard' : 'En attente';
        const ecart = isDone && realUtcMs !== null && eUtcMs !== null ? Math.round((realUtcMs - eUtcMs) / 864e5) : null;

        const newTask: Record<string, any> = {
          id: tid,
          code: cleCode(r.Code_Client || r.code || r.Code || ''),
          titre: String(r.Titre_Tache || r.titre || r.Titre || 'Tâche commerciale').trim(),
          desc: String(r.Description || r.desc || '').trim(),
          echeance: echeanceIso,
          statut: rawStatut || etat,
          demandeur: String(r.demandeur || r.Demandeur || '').trim(),
          dateReal: dateRealIso,
          realisePar: String(r.Realise_Par || r.realisePar || '').trim(),
          dateCreation: isoDate(r.Date_Creation || r.dateCreation || now),
          chef: String(r.Chef || r.chef || r.nom_chef_zone || '— Non rattaché —').trim(),
          superviseur: String(r.Superviseur || r.superviseur || '').trim(),
          cdr: String(r.Cdr || r.cdr || r.delegation || '').trim(),
          repr: String(r.Repr || r.repr || '').trim(),
          clientNom: String(r.Client_Nom || r.clientNom || r.raison_social || '').trim(),
          trouve: true,
          done: isDone,
          late: isLate,
          etat,
          ecart,
          _webhookUpdatedAt: nowMs
        };

        if (!firstValid) firstValid = newTask;
        const existingIdx = taskIndexById.get(tid);
        if (existingIdx !== undefined) {
          existingTasks[existingIdx] = { ...existingTasks[existingIdx], ...newTask };
          updated++;
        } else {
          const addedIdx = addedIndexById.get(tid);
          if (addedIdx !== undefined) {
            addedTasks[addedIdx] = { ...addedTasks[addedIdx], ...newTask };
          } else {
            addedIndexById.set(tid, addedTasks.length);
            addedTasks.push(newTask);
            added++;
          }
        }
      }

      if (added > 0 || updated > 0) {
        const finalTasks = addedTasks.length > 0 ? [...addedTasks.reverse(), ...existingTasks] : existingTasks;
        writeJsonFileAtomic(TASKS_FILE, { tasks: finalTasks, maj: majStr });
        // Invalidate cached overview responses so subsequent sync-drive reads include merged tasks
        for (const key of syncResponseCache.keys()) {
          if (key.startsWith('overview:')) {
            syncResponseCache.delete(key);
          }
        }
      }

      return { addedCount: added, updatedCount: updated, sample: firstValid };
    });

    if (addedCount === 0 && updatedCount === 0) {
      return res.status(400).json({
        success: false,
        error: 'Aucune tâche valide (ID_Tache manquant) dans le payload AppSheet'
      });
    }

    return res.json({
      success: true,
      message: 'Données AppSheet réceptionnées et enregistrées avec succès dans les tâches Eskiflow',
      timestamp: now.toISOString(),
      receivedCount: rows.length,
      addedCount,
      updatedCount,
      sample
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur de réception du webhook AppSheet';
    return res.status(400).json({
      success: false,
      error: msg
    });
  }
});

app.get('/api/appsheet/info', requireAuth, requireAdmin, (_req: AuthenticatedRequest, res: Response) => {
  return res.json({
    app: 'Eskiflow Task Dashboard',
    status: 'ready',
    webhookEndpoint: '/api/appsheet/webhook',
    supportedMethods: ['POST'],
    webhookSecretConfigured: Boolean((process.env.APPSHEET_WEBHOOK_SECRET || '').trim()),
    help: 'Connectez AppSheet soit en pointant directement sur le Google Sheet Drive, soit via Automation Webhook POST.'
  });
});

// =========================================================================
// ENDPOINTS PERSISTANTS DE SYNCHRONISATION DES TÂCHES
// =========================================================================
app.get('/api/tasks', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  if (!authUser.isAdmin && !authUser.allowedModules.includes('pOverview')) {
    return res.status(403).json({ success: false, error: 'Accès non autorisé à ce module' });
  }
  const saved = readJsonFile<{ tasks: any[]; maj?: string } | any[]>(TASKS_FILE, []);
  const list = Array.isArray(saved) ? saved : (saved.tasks || []);
  const maj = (!Array.isArray(saved) && saved?.maj) ? saved.maj : '';
  const filtered = (authUser.isAdmin || authUser.isGlobalManager)
    ? list
    : list.filter((t) => isRecordAuthorizedForUser({
        chefZone: t.chef,
        superviseur: t.superviseur,
        repr: t.repr,
        realisePar: t.realisePar,
        demandeur: t.demandeur
      }, authUser));
  return res.json({ success: true, tasks: filtered, maj });
});

app.post('/api/tasks', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tasks, maj } = req.body || {};
    if (!Array.isArray(tasks) || hasForbiddenKeys(req.body)) {
      return res.status(400).json({ success: false, error: 'Format invalide' });
    }
    const majStr = typeof maj === 'string' && maj.trim() ? maj.trim() : formatMajDate();
    await withFileLock(TASKS_FILE, () => {
      writeJsonFileAtomic(TASKS_FILE, { tasks, maj: majStr });
    });
    return res.json({ success: true, count: tasks.length });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur sauvegarde tâches';
    return res.status(500).json({ success: false, error: msg });
  }
});

app.post('/api/config/tasks-file-id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tasksFileId } = req.body || {};
    const cleaned = String(tasksFileId || '').trim();
    if (cleaned && !isValidDriveId(cleaned)) {
      return res.status(400).json({ success: false, error: 'Identifiant Google Drive invalide' });
    }
    await withFileLock(CONFIG_FILE, () => {
      const cfg = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
      cfg.tasksFileId = cleaned;
      writeJsonFileAtomic(CONFIG_FILE, cfg);
    });
    scheduleRemoteAuthSync();
    return res.json({ success: true, tasksFileId: cleaned });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erreur sauvegarde configuration';
    return res.status(500).json({ success: false, error: msg });
  }
});

function scheduleSequentialBackgroundTask(delayMs: number, task: () => Promise<void>): void {
  const t = setTimeout(() => {
    void task().catch(() => {});
  }, delayMs);
  t.unref();
}

async function warmDatasetByKey(cacheKey: string, liveLoader: () => Promise<any>, diskLoader?: () => Promise<any>): Promise<void> {
  if (isMemoryPressureHigh()) return;
  try {
    await withSyncCache(cacheKey, false, liveLoader, diskLoader);
  } catch (err) {
    console.warn(`[Warmup] ${cacheKey}:`, err instanceof Error ? err.message : err);
  }
}

async function warmStartupCaches() {
  try {
    const savedConfig = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
    const clientsFileId = isValidDriveId(savedConfig.clientsFileId) ? savedConfig.clientsFileId : CONFIG_DRIVE.CLIENTS_FILE_ID;
    const tasksFileId = isValidDriveId(savedConfig.tasksFileId) ? savedConfig.tasksFileId : CONFIG_DRIVE.TASKS_FILE_ID;

    // Étape 1 : pré-charger immédiatement la vue Tâches depuis le disque + refresh live en arrière-plan
    await warmDatasetByKey(
      `overview:${tasksFileId}:${clientsFileId}`,
      () => loadOverviewPayload(tasksFileId, clientsFileId, false, false),
      () => loadOverviewPayload(tasksFileId, clientsFileId, false, true)
    );

    // Étape 2 : pré-charger séquentiellement Inventaire, Frigos puis Visites sans pic mémoire (< 512 Mo)
    scheduleSequentialBackgroundTask(10_000, async () => {
      await warmDatasetByKey(
        `frigos-inventaire:${CONFIG_DRIVE.FRIGOS_INVENTAIRE_FILE_ID}:${CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET}`,
        () => loadFrigosInventairePayload(CONFIG_DRIVE.FRIGOS_INVENTAIRE_FILE_ID, CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET, false),
        () => loadFrigosInventairePayload(CONFIG_DRIVE.FRIGOS_INVENTAIRE_FILE_ID, CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET, true)
      );
      scheduleSequentialBackgroundTask(12_000, async () => {
        await warmDatasetByKey(
          `frigos:${CONFIG_DRIVE.FRIGOS_FILE_ID}:${CONFIG_DRIVE.FRIGOS_SHEET}`,
          () => loadFrigosPayload(CONFIG_DRIVE.FRIGOS_FILE_ID, CONFIG_DRIVE.FRIGOS_SHEET, false),
          () => loadFrigosPayload(CONFIG_DRIVE.FRIGOS_FILE_ID, CONFIG_DRIVE.FRIGOS_SHEET, true)
        );
        scheduleSequentialBackgroundTask(12_000, async () => {
          await warmDatasetByKey(
            `visites:${clientsFileId}`,
            () => loadVisitesPayload(clientsFileId, false, false),
            () => loadVisitesPayload(clientsFileId, false, true)
          );
        });
      });
    });

    // Rafraîchissement doux toutes les 8 min uniquement si des utilisateurs ont été actifs récemment
    const bgInterval = setInterval(async () => {
      if (Date.now() - lastUserActivityAt > 25 * 60 * 1000 || isMemoryPressureHigh()) return;
      const cfg = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
      const cId = isValidDriveId(cfg.clientsFileId) ? cfg.clientsFileId : CONFIG_DRIVE.CLIENTS_FILE_ID;
      const tId = isValidDriveId(cfg.tasksFileId) ? cfg.tasksFileId : CONFIG_DRIVE.TASKS_FILE_ID;
      const candidates: Array<[string, () => Promise<any>, () => Promise<any>]> = [
        [`overview:${tId}:${cId}`, () => loadOverviewPayload(tId, cId, false, false), () => loadOverviewPayload(tId, cId, false, true)],
        [`frigos-inventaire:${CONFIG_DRIVE.FRIGOS_INVENTAIRE_FILE_ID}:${CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET}`, () => loadFrigosInventairePayload(CONFIG_DRIVE.FRIGOS_INVENTAIRE_FILE_ID, CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET, false), () => loadFrigosInventairePayload(CONFIG_DRIVE.FRIGOS_INVENTAIRE_FILE_ID, CONFIG_DRIVE.FRIGOS_INVENTAIRE_SHEET, true)]
      ];
      for (const [key, liveFn, diskFn] of candidates) {
        if (isMemoryPressureHigh()) break;
        const entry = syncResponseCache.get(key);
        if (!entry || entry.isDiskWarm || Date.now() - entry.loadedAt >= SYNC_CACHE_TTL) {
          await warmDatasetByKey(key, liveFn, diskFn);
          await new Promise((r) => setTimeout(r, 4000));
        }
      }
    }, 8 * 60 * 1000);
    bgInterval.unref();
  } catch (err) {
    console.warn('[Warmup] Erreur pré-chargement:', err instanceof Error ? err.message : err);
  }
}

// =========================================================================
// SERVER BOOTSTRAP (VITE IN DEV, STATIC DIST IN PROD)
// =========================================================================
async function startServer() {
  await hydrateRemoteAuthState();
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  const isProd = !isDevEnv && (process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start' || fs.existsSync(distIndex));

  if (isProd) {
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html') || filePath.endsWith('sw.js') || filePath.includes('registerSW')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes('assets')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        }
      }));
    }
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      // Ne jamais renvoyer index.html (text/html) pour un chunk JS/CSS ou asset manquant après déploiement
      if (req.path.startsWith('/assets/') || /\.(js|mjs|css|map|png|jpg|jpeg|svg|ico|webp|woff2?|json)$/i.test(req.path)) {
        return res.status(404).end();
      }
      if (fs.existsSync(distIndex)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(distIndex);
      } else {
        res.status(503).send('Application en cours de génération... Veuillez recharger dans quelques secondes.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Erreur serveur interne';
    console.error('[ExpressError]', msg);
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: msg });
    }
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Serveur prêt sur http://0.0.0.0:${PORT} (mode: ${isProd ? 'production' : 'development'})`);
    setTimeout(() => { warmStartupCaches(); }, 100);
  });

  let shuttingDown = false;
  const gracefulShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[Shutdown] Signal ${signal} reçu, arrêt gracieux...`);
    try {
      if (excelDebounceTimer) {
        clearTimeout(excelDebounceTimer);
        excelDebounceTimer = null;
        await writeSyncExcelNow();
      } else if (pendingExcelPromise) {
        await pendingExcelPromise;
      }
      await remoteSyncChain;
    } catch {}
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => { void gracefulShutdown('SIGTERM'); });
  process.on('SIGINT', () => { void gracefulShutdown('SIGINT'); });
}

startServer();
