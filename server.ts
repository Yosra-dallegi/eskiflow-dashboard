import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import * as XLSX from 'xlsx';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Google Drive File IDs from the user's project
const CONFIG_DRIVE = {
  FRIGOS_FILE_ID: '1L8O1npeycGhvF-Rohc3dK67FbQMoV9oh',
  FRIGOS_SHEET: 'FREEZER_LISTING',
  CLIENTS_FILE_ID: '14g_5J2EDKs48CUGGdvHGPOhnuRhmx2mw',
  TASKS_FILE_ID: process.env.TASKS_FILE_ID || '1VwA9HBrPxmdgarXdBIHEmivx1JgYfvQ3vzpEqZYCexE',
  TASKS_GID: '2091396533',
  VISITES_FILE_ID: '1VwA9HBrPxmdgarXdBIHEmivx1JgYfvQ3vzpEqZYCexE',
  VISITES_GID: '1430902183',
  REALISATION_FILE_ID: '1l4kAb0Ef-JCfr8dRIPSVYkEaa2S8Gsh3'
};

const CONFIDENTIEL_VISITE_EMAILS = [
  'yosra.dallegi@vilavi.tn',
  'yosra.dallgi@vilavi.tn',
  'oubaiedallah.woissoissi@vilavi.tn',
  'sofiene.gafsi@vilavi.tn'
];

const app = express();
app.use(express.json());

// Helper function to normalize headers
function norm(h: any): string {
  return String(h == null ? '' : h)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\.\,\-\/\\]+/g, '_')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^_+|_+$/g, '');
}

function findCol(keys: string[], ...candidates: string[]): string | null {
  for (const c of candidates) {
    if (keys.includes(c)) return c;
  }
  for (const c of candidates) {
    const found = keys.find((k) => k === c || k.startsWith(c + '_') || k.endsWith('_' + c));
    if (found) return found;
  }
  for (const c of candidates) {
    const found = keys.find((k) => k.includes(c));
    if (found) return found;
  }
  return null;
}

function cleCode(v: any): string {
  const t = String(v == null ? '' : v).trim();
  if (t === '') return '';
  const n = Number(t.replace(/\s/g, '').replace(',', '.'));
  return isNaN(n) ? t : String(n);
}

function num(v: any): number {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v || '').replace(/\s/g, '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

function isoDate(v: any): string {
  if (!v) return '';
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = ('0' + (v.getMonth() + 1)).slice(-2);
    const d = ('0' + v.getDate()).slice(-2);
    return `${y}-${m}-${d}`;
  }
  if (typeof v === 'number' && v > 20000 && v < 60000) {
    const date = new Date(Math.round((v - 25569) * 86400 * 1000));
    const y = date.getFullYear();
    const m = ('0' + (date.getMonth() + 1)).slice(-2);
    const d = ('0' + date.getDate()).slice(-2);
    return `${y}-${m}-${d}`;
  }
  const s = String(v).trim();
  const m1 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m1) return `${m1[3]}-${('0' + m1[2]).slice(-2)}-${('0' + m1[1]).slice(-2)}`;
  const m2 = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m2) return `${m2[1]}-${('0' + m2[2]).slice(-2)}-${('0' + m2[3]).slice(-2)}`;
  return s;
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

// Function to download file from Google Drive via Node.js
async function downloadDriveFileBuffer(fileId: string, authHeader?: string, gid?: string): Promise<Buffer> {
  const publicHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
  };
  const authHeaders: Record<string, string> = {
    ...publicHeaders,
    ...(authHeader ? { Authorization: authHeader } : {})
  };

  // 1. Priorité Google Sheets : export direct CSV (avec gid si fourni) ou XLSX
  try {
    const exportUrl = gid
      ? `https://docs.google.com/spreadsheets/d/${fileId}/export?format=csv&gid=${gid}&_t=${Date.now()}`
      : `https://docs.google.com/spreadsheets/d/${fileId}/export?format=xlsx&_t=${Date.now()}`;
    
    // Essayer sans Authorization d'abord car les documents publics renvoient 401 si un token non-Google est transmis
    let exportRes = await fetch(exportUrl, { headers: publicHeaders, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    if (!exportRes.ok && authHeader) {
      exportRes = await fetch(exportUrl, { headers: authHeaders, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    }
    if (exportRes.ok) {
      const expArr = await exportRes.arrayBuffer();
      const expBuf = Buffer.from(expArr);
      const sample = expBuf.subarray(0, 100).toString('utf-8');
      if (!sample.includes('<!DOCTYPE html>') && !sample.includes('<html')) {
        return expBuf;
      }
    }
  } catch (e) {}

  // 2. Try direct download URL with virus scan bypass confirm=t
  try {
    const directUrl = `https://drive.google.com/uc?export=download&id=${fileId}&confirm=t`;
    let res = await fetch(directUrl, { headers: publicHeaders, redirect: 'follow' });
    if (!res.ok && authHeader) {
      res = await fetch(directUrl, { headers: authHeaders, redirect: 'follow' });
    }
    if (res.ok) {
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      const firstChars = buf.subarray(0, 100).toString('utf-8');
      if (!firstChars.includes('<!DOCTYPE html>') && !firstChars.includes('<html')) {
        return buf;
      }
    }
  } catch (e) {}

  // 3. Fallback to format=xlsx
  try {
    const exportUrl = `https://docs.google.com/spreadsheets/d/${fileId}/export?format=xlsx`;
    let exportRes = await fetch(exportUrl, { headers: publicHeaders, redirect: 'follow' });
    if (!exportRes.ok && authHeader) {
      exportRes = await fetch(exportUrl, { headers: authHeaders, redirect: 'follow' });
    }
    if (exportRes.ok) {
      const expArr = await exportRes.arrayBuffer();
      const expBuf = Buffer.from(expArr);
      if (!expBuf.subarray(0, 100).toString('utf-8').includes('<!DOCTYPE html>')) {
        return expBuf;
      }
    }
  } catch (e) {}

  throw new Error(`Échec du téléchargement Google Drive (${fileId})`);
}

// =========================================================================
// STOCKAGE PERSISTANT SERVEUR (Données, Mots de passe, Permissions & Tâches)
// =========================================================================
const DATA_DIR = path.resolve(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const PASSWORDS_FILE = path.resolve(DATA_DIR, 'passwords.json');
const PERMISSIONS_FILE = path.resolve(DATA_DIR, 'cdz_permissions.json');
const MANAGERS_FILE = path.resolve(DATA_DIR, 'managers.json');
const TASKS_FILE = path.resolve(DATA_DIR, 'tasks.json');
const CONFIG_FILE = path.resolve(DATA_DIR, 'config.json');
const SYNC_STATUS_FILE = path.resolve(DATA_DIR, 'sync_status.json');

// Interface du journal d'état de synchronisation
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

function logSyncEvent(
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
) {
  try {
    const state = readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
    const now = new Date();
    const z = (n: number) => ('0' + n).slice(-2);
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

    writeJsonFile(SYNC_STATUS_FILE, state);

    // Générer automatiquement le fichier Excel de synthèse après chaque événement
    writeSyncExcel(state);
  } catch (e: any) {
    console.warn('[SyncStatus] Erreur écriture log:', e.message);
  }
}

// Génère un fichier Excel résumant l'état de synchronisation (mis à jour après chaque sync)
function writeSyncExcel(data?: SyncStatusData) {
  try {
    const state = data || readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
    const wb = XLSX.utils.book_new();

    // ---- Feuille 1 : État Actuel des 3 bases ----
    const etatRows = Object.entries(state.bases || {}).map(([, b]) => ({
      'Base de données': b.name,
      'Statut': b.status === 'SUCCESS' ? '✅ Succès' : '❌ Erreur',
      'Dernière synchronisation': b.lastSync || '—',
      'Dernière réussite': b.lastSuccess || '—',
      'Enregistrements chargés': b.totalRecords || 0,
      'Durée (ms)': b.durationMs || 0,
      'Source utilisée': b.sourceUsed || '—',
      'Message d\'erreur': b.error || ''
    }));
    if (etatRows.length === 0) {
      etatRows.push({
        'Base de données': 'Aucune synchronisation encore effectuée',
        'Statut': '—', 'Dernière synchronisation': '—', 'Dernière réussite': '—',
        'Enregistrements chargés': 0, 'Durée (ms)': 0, 'Source utilisée': '—', 'Message d\'erreur': ''
      });
    }
    const ws1 = XLSX.utils.json_to_sheet(etatRows);
    // Largeur des colonnes
    ws1['!cols'] = [{ wch: 28 }, { wch: 12 }, { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 12 }, { wch: 40 }, { wch: 50 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'État Actuel');

    // ---- Feuille 2 : Historique des synchronisations ----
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
        'Date & Heure': '—', 'Base de données': 'Aucun historique disponible', 'Statut': '—',
        'Lignes chargées': 0, 'Durée (ms)': 0, 'Source': '—', 'Erreur / Détails': ''
      });
    }
    const ws2 = XLSX.utils.json_to_sheet(histRows);
    ws2['!cols'] = [{ wch: 22 }, { wch: 28 }, { wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 40 }, { wch: 50 }];
    XLSX.utils.book_append_sheet(wb, ws2, 'Historique');

    const excelPath = path.resolve(DATA_DIR, 'journal_synchro_eskiflow.xlsx');
    XLSX.writeFile(wb, excelPath);
    console.log('[SyncExcel] Fichier Excel mis à jour :', excelPath);
  } catch (e: any) {
    console.warn('[SyncExcel] Erreur génération Excel:', e.message);
  }
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.warn(`Erreur lecture ${filePath}:`, e);
  }
  return fallback;
}

function writeJsonFile(filePath: string, data: any) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (e) {
    console.error(`Erreur ecriture ${filePath}:`, e);
  }
}

// Cache mémoire pour l'index clients afin d'éviter de re-télécharger/re-parser le gros classeur à chaque requête
let memoizedClientsIndex: Record<string, any> | null = null;
let lastClientsIndexLoad = 0;
const CLIENTS_CACHE_TTL = 10 * 60 * 1000; // 10 minutes

async function loadClientsIndex(clientsFileId: string, authHeader?: string, forceRefresh = false): Promise<{ clientsIndex: Record<string, any>; clientErrorMsg: string | null; durationMs: number; sourceUsed: string }> {
  const startClients = Date.now();
  let clientErrorMsg: string | null = null;
  let clientsIndex: Record<string, any> = {};
  let sourceUsed = '';
  const cacheClientPath = path.resolve(__dirname, 'public/data/clients_base_cache.xlsx');

  const isClientsCacheFresh = !forceRefresh && memoizedClientsIndex && (Date.now() - lastClientsIndexLoad < CLIENTS_CACHE_TTL);
  if (isClientsCacheFresh) {
    clientsIndex = memoizedClientsIndex!;
    sourceUsed = `Google Sheet (${clientsFileId} - mémoire)`;
  } else {
    let clientBuffer: Buffer | null = null;
    // Priorité 1 : Téléchargement LIVE depuis le Google Sheet Base Clients
    try {
      clientBuffer = await downloadDriveFileBuffer(clientsFileId, authHeader);
      if (clientBuffer && clientBuffer.length > 5000) {
        sourceUsed = `Google Sheet live (${clientsFileId})`;
        try {
          fs.mkdirSync(path.dirname(cacheClientPath), { recursive: true });
          fs.writeFileSync(cacheClientPath, clientBuffer);
        } catch {}
      }
    } catch (err: any) {
      clientErrorMsg = err.message;
      console.warn('Erreur téléchargement Drive base clients, repli cache local:', err.message);
    }

    // Priorité 2 (Repli uniquement si Google Drive est inaccessible) : Fichier local de cache
    if (!clientBuffer && fs.existsSync(cacheClientPath)) {
      try {
        clientBuffer = fs.readFileSync(cacheClientPath);
        sourceUsed = 'Cache local Base Clients (repli)';
      } catch {}
    }

    if (clientBuffer) {
      try {
        const clWb = XLSX.read(clientBuffer, { type: 'buffer' });
        const clSheetName = clWb.SheetNames.find((s) => s.toLowerCase().includes('client') || s.toLowerCase().includes('base')) || clWb.SheetNames[0];
        const clSheet = clWb.Sheets[clSheetName];
        const rawClData: any[][] = clSheet ? XLSX.utils.sheet_to_json(clSheet, { header: 1 }) : [];
        if (rawClData.length >= 2) {
          const clHeads = (rawClData[0] || []).map(norm);
          const kCode = findCol(clHeads, 'code_client', 'client_code', 'code');
          const kChef = findCol(clHeads, 'nom_chef_zone', 'chef_zone', 'chef');
          const kCdr = findCol(clHeads, 'des_delegation', 'cdr', 'delegation');
          const kRepr = findCol(clHeads, 'nom_rep', 'repr_nom', 'representant');
          const kCodeRep = findCol(clHeads, 'code_rep', 'rep_code');
          const kNom = findCol(clHeads, 'raison_social', 'client_nom', 'nom');
          const kCa25 = findCol(clHeads, 'ca_2025', 'ca_ttc_sell_out_2025');
          const kCa26 = findCol(clHeads, 'ca_2026', 'ca_ttc_sell_out_2026');
          const kStatut = findCol(clHeads, 'statut');
          const kDins = findCol(clHeads, 'date_inscription', 'date_insc');
          const kLat = findCol(clHeads, 'latitude', 'lat');
          const kLng = findCol(clHeads, 'longitude', 'lng');
          const kHab = findCol(clHeads, 'etat_d_avancement_habillage', 'habillage');
          const kNbrFrz = findCol(clHeads, 'nbr_frz', 'nombre_frz', 'frigos');
          const kAct = findCol(clHeads, 'activite', 'activity');
          const kClasse = findCol(clHeads, 'classe', 'segment');
          const kDateDernFact = findCol(clHeads, 'date_derniere_facture', 'date_der_fac');
          const kRout = findCol(clHeads, 'routing', 'tournee');
          const kGsm = findCol(clHeads, 'gsm_sys', 'gsm_fid', 'gsm');

          rawClData.slice(1).forEach((r) => {
            const o: Record<string, any> = {};
            clHeads.forEach((h, i) => { if (h) o[h] = r[i]; });
            const code = cleCode(kCode ? o[kCode] : '');
            if (code) {
              const clientEntry = {
                code,
                chef: String(kChef ? o[kChef] || '' : '').trim(),
                cdr: String(kCdr ? o[kCdr] || '' : '').trim(),
                repr: String(kRepr ? o[kRepr] || '' : '').trim(),
                codeRep: String(kCodeRep ? o[kCodeRep] || '' : '').trim(),
                nom: String(kNom ? o[kNom] || '' : '').trim(),
                ca25: kCa25 ? num(o[kCa25]) : 0,
                ca26: kCa26 ? num(o[kCa26]) : 0,
                statut: String(kStatut ? o[kStatut] || '' : '').trim(),
                dateInsc: kDins ? isoDate(o[kDins]) : '',
                inscrit: kDins ? String(o[kDins] || '').trim() !== '' : false,
                lat: kLat ? num(o[kLat]) : 0,
                lng: kLng ? num(o[kLng]) : 0,
                habillage: String(kHab ? o[kHab] || '' : '').trim(),
                nbrFrz: kNbrFrz ? num(o[kNbrFrz]) : 0,
                activite: String(kAct ? o[kAct] || '' : '').trim(),
                classe: String(kClasse ? o[kClasse] || '' : '').trim(),
                dateDernFact: kDateDernFact ? isoDate(o[kDateDernFact]) : '',
                routing: String(kRout ? o[kRout] || '' : '').trim(),
                gsm: String(kGsm ? o[kGsm] || '' : '').trim()
              };
              clientsIndex[code] = clientEntry;
              const unpadded = code.replace(/^0+/, '');
              if (unpadded && unpadded !== code) {
                clientsIndex[unpadded] = clientEntry;
              }
            }
          });

          memoizedClientsIndex = clientsIndex;
          lastClientsIndexLoad = Date.now();
        }
      } catch (err: any) {
        clientErrorMsg = err.message;
        console.warn('Erreur parsing base clients:', err.message);
      }
    }
  }

  return { clientsIndex, clientErrorMsg, durationMs: Date.now() - startClients, sourceUsed };
}

// API endpoint: Automatic Google Drive synchronisation (supports overview/tasks, frigos, visites, and realisation)
app.get('/api/sync-drive', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  const type = (req.query.type as string) || 'frigos';
  const authHeader = req.headers.authorization;

  const now = new Date();
  const z = (n: number) => ('0' + n).slice(-2);
  const majStr = `${z(now.getDate())}/${z(now.getMonth() + 1)}/${now.getFullYear()} ${z(now.getHours())}:${z(now.getMinutes())}`;

  try {
    // -------------------------------------------------------------
    // CAS 0 : VISITES CLIENTS CONFIDENTIELLES (Rapprochement Base Client)
    // -------------------------------------------------------------
    if (type === 'visites') {
      const reqUserEmail = String(req.query.userEmail || req.headers['x-user-email'] || '').trim().toLowerCase();
      if (!CONFIDENTIEL_VISITE_EMAILS.includes(reqUserEmail)) {
        return res.status(403).json({
          success: false,
          error: 'Accès confidentiel refusé : section réservée uniquement à Sofiene Gafsi, Oubaiedallah Woissoissi et Yosra Dallegi.'
        });
      }

      const savedConfig = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
      const clientsFileId = (req.query.clientsFileId as string) || savedConfig.clientsFileId || CONFIG_DRIVE.CLIENTS_FILE_ID;
      const forceClients = req.query.force === '1' || req.query.force === 'true';
      const { clientsIndex, sourceUsed: clientsSourceUsed } = await loadClientsIndex(clientsFileId, authHeader, forceClients);

      // Liste dédupliquée des clients de la Base Clients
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

      let rawVisiteData: any[][] = [];
      let visiteSourceUsed = '';
      const cacheVisiteCsvPath = path.resolve(__dirname, 'public/data/visites_cache.csv');

      try {
        const visiteBuffer = await downloadDriveFileBuffer(CONFIG_DRIVE.VISITES_FILE_ID, authHeader, CONFIG_DRIVE.VISITES_GID);
        const csvStr = visiteBuffer.toString('utf-8');
        const isCsv = csvStr.includes('ID_Visite') || csvStr.includes('CODE_CLIENT') || csvStr.includes(',');
        const visWb = isCsv
          ? XLSX.read(csvStr, { type: 'string' })
          : XLSX.read(visiteBuffer, { type: 'buffer' });
        const visSheetName = visWb.SheetNames.find((s) => s.toLowerCase().includes('visite')) || visWb.SheetNames[0];
        const visSheet = visWb.Sheets[visSheetName];
        if (visSheet) {
          rawVisiteData = XLSX.utils.sheet_to_json(visSheet, { header: 1 });
          visiteSourceUsed = `Google Sheet (${CONFIG_DRIVE.VISITES_FILE_ID} - gid=${CONFIG_DRIVE.VISITES_GID})`;
          try {
            fs.mkdirSync(path.dirname(cacheVisiteCsvPath), { recursive: true });
            fs.writeFileSync(cacheVisiteCsvPath, isCsv ? visiteBuffer : XLSX.utils.sheet_to_csv(visSheet));
          } catch {}
        }
      } catch (err: any) {
        console.warn('Erreur lecture Drive Visite Client, tentative directe / cache:', err.message);
        try {
          const directUrl = `https://docs.google.com/spreadsheets/d/${CONFIG_DRIVE.VISITES_FILE_ID}/export?format=csv&gid=${CONFIG_DRIVE.VISITES_GID}&_t=${Date.now()}`;
          const resDirect = await fetch(directUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
            redirect: 'follow'
          });
          if (resDirect.ok) {
            const csvText = await resDirect.text();
            if (csvText.includes('ID_Visite') || csvText.includes('CODE_CLIENT')) {
              const directWb = XLSX.read(csvText, { type: 'string' });
              const directSheet = directWb.Sheets[directWb.SheetNames[0]];
              if (directSheet) {
                rawVisiteData = XLSX.utils.sheet_to_json(directSheet, { header: 1 });
                visiteSourceUsed = `Google Sheet direct (${CONFIG_DRIVE.VISITES_FILE_ID})`;
                try {
                  fs.mkdirSync(path.dirname(cacheVisiteCsvPath), { recursive: true });
                  fs.writeFileSync(cacheVisiteCsvPath, csvText, 'utf-8');
                } catch {}
              }
            }
          }
        } catch {}

        if (rawVisiteData.length < 2 && fs.existsSync(cacheVisiteCsvPath)) {
          try {
            const cachedCsv = fs.readFileSync(cacheVisiteCsvPath, 'utf-8');
            const cachedWb = XLSX.read(cachedCsv, { type: 'string' });
            const cachedSheet = cachedWb.Sheets[cachedWb.SheetNames[0]];
            if (cachedSheet) {
              rawVisiteData = XLSX.utils.sheet_to_json(cachedSheet, { header: 1 });
              visiteSourceUsed = 'Cache local Visites Clients';
            }
          } catch {}
        }
      }

      const visites: any[] = [];
      if (rawVisiteData.length >= 2) {
        const vHeads = (rawVisiteData[0] || []).map(norm);
        const kId = findCol(vHeads, 'id_visite', 'id');
        const kDate = findCol(vHeads, 'date_visite', 'date');
        const kPos = findCol(vHeads, 'position_pointage', 'position', 'pointage', 'gps');
        const kCode = findCol(vHeads, 'code_client', 'client_code', 'code');
        const kStatutGps = findCol(vHeads, 'statut_gps', 'statut');
        const kVisiteur = findCol(vHeads, 'visiteur', 'email', 'utilisateur');

        rawVisiteData.slice(1).forEach((r, idx) => {
          const o: Record<string, any> = {};
          vHeads.forEach((h, i) => { if (h) o[h] = r[i]; });
          const rawCode = kCode ? o[kCode] : '';
          const code = cleCode(rawCode);
          if (!code && !(kId ? o[kId] : '')) return;

          const unpadded = code.replace(/^0+/, '');
          const cl = clientsIndex[code] || clientsIndex[unpadded] || {};
          const posRaw = String((kPos ? o[kPos] : '') || '').trim();
          const statutGpsRaw = String((kStatutGps ? o[kStatutGps] : '') || '').trim();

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

          const visiteurEmail = String((kVisiteur ? o[kVisiteur] : '') || '').trim().toLowerCase();
          const visiteurNom = visiteurEmail
            ? visiteurEmail.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())
            : 'Non renseigné';

          visites.push({
            id: String((kId ? o[kId] : '') || `VIS-${idx + 1}`),
            date: isoDate(kDate ? o[kDate] : ''),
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
        });
      }

      return res.json({
        success: true,
        type: 'visites',
        source: `${clientsSourceUsed || 'Base Clients'} + ${visiteSourceUsed}`,
        totalVisites: visites.length,
        totalClients: uniqueClients.length,
        maj: majStr,
        visites,
        clients: uniqueClients
      });
    }

    // -------------------------------------------------------------
    // CAS 1 : VUE D'ENSEMBLE (Tâches & Base Clients)
    // -------------------------------------------------------------
    if (type === 'overview' || type === 'tasks') {
      const savedConfig = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
      const clientsFileId = (req.query.clientsFileId as string) || savedConfig.clientsFileId || CONFIG_DRIVE.CLIENTS_FILE_ID;
      const tasksFileId = (req.query.tasksFileId as string) || (req.query.fileId as string) || savedConfig.tasksFileId || CONFIG_DRIVE.TASKS_FILE_ID;

      // 1. Obtenir l'index clients ultra-rapidement (depuis la mémoire ou le cache local)
      const { clientsIndex, clientErrorMsg, durationMs: clientsDurationMs } = await loadClientsIndex(clientsFileId, authHeader);

      // Enregistrer l'état de synchronisation de la base clients
      const clientsCount = Object.keys(clientsIndex).length;
      if (clientsCount > 0) {
        logSyncEvent('clients', {
          status: 'SUCCESS',
          records: clientsCount,
          durationMs: clientsDurationMs,
          sourceUsed: `Google Drive (${clientsFileId})`,
          fileId: clientsFileId
        });
      } else {
        logSyncEvent('clients', {
          status: 'ERROR',
          records: 0,
          durationMs: clientsDurationMs,
          error: clientErrorMsg || 'Aucun client lu depuis Google Drive ni depuis le cache',
          fileId: clientsFileId
        });
      }

      // 2. Download Tasks from tasksFileId OR default Google Sheet (10 000+ tâches)
      const startTasks = Date.now();
      let taskErrorMsg: string | null = null;
      let rawTaskData: any[][] = [];
      let taskSourceUsed = '';

      const effectiveTasksFileId = tasksFileId || CONFIG_DRIVE.TASKS_FILE_ID;
      if (effectiveTasksFileId) {
        try {
          const taskBuffer = await downloadDriveFileBuffer(effectiveTasksFileId, authHeader, CONFIG_DRIVE.TASKS_GID);
          const isCsv = taskBuffer.subarray(0, 100).toString('utf-8').includes('ID_Tache') || taskBuffer.subarray(0, 50).toString('utf-8').includes(',');
          const taskWb = isCsv
            ? XLSX.read(taskBuffer.toString('utf-8'), { type: 'string' })
            : XLSX.read(taskBuffer, { type: 'buffer' });
          const taskSheetName = taskWb.SheetNames.find((s) => s.toLowerCase().includes('tach')) || taskWb.SheetNames[0];
          const taskSheet = taskWb.Sheets[taskSheetName];
          if (taskSheet) {
            rawTaskData = XLSX.utils.sheet_to_json(taskSheet, { header: 1 });
            taskSourceUsed = `Google Sheet (${effectiveTasksFileId} - ${taskSheetName})`;
            // Sauvegarder dans le cache local pour accélérer les prochains redémarrages
            try {
              const cacheCsvPath = path.resolve(__dirname, 'public/data/eskiflow_taches.csv');
              fs.mkdirSync(path.dirname(cacheCsvPath), { recursive: true });
              fs.writeFileSync(cacheCsvPath, isCsv ? taskBuffer : XLSX.utils.sheet_to_csv(taskSheet));
            } catch {}
          }
        } catch (err: any) {
          taskErrorMsg = err.message;
          console.warn('Erreur lecture Drive pour tâches, tentative directe Google Sheet CSV:', err.message);
          try {
            const directUrl = `https://docs.google.com/spreadsheets/d/${effectiveTasksFileId}/export?format=csv&gid=${CONFIG_DRIVE.TASKS_GID}&_t=${Date.now()}`;
            const resDirect = await fetch(directUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
              redirect: 'follow'
            });
            if (resDirect.ok) {
              const csvText = await resDirect.text();
              if (csvText.includes('ID_Tache') || csvText.includes(',')) {
                const directWb = XLSX.read(csvText, { type: 'string' });
                const directSheet = directWb.Sheets[directWb.SheetNames[0]];
                if (directSheet) {
                  rawTaskData = XLSX.utils.sheet_to_json(directSheet, { header: 1 });
                  taskSourceUsed = `Google Sheet direct (${effectiveTasksFileId} - ${CONFIG_DRIVE.TASKS_GID})`;
                  try {
                    const cacheCsvPath = path.resolve(__dirname, 'public/data/eskiflow_taches.csv');
                    fs.mkdirSync(path.dirname(cacheCsvPath), { recursive: true });
                    fs.writeFileSync(cacheCsvPath, csvText, 'utf-8');
                  } catch {}
                }
              }
            }
          } catch (eDirect: any) {
            console.warn('Erreur repli direct Google Sheet CSV:', eDirect.message);
          }
        }
      }

      // If no tasks loaded from Drive yet, check if persisted tasks exist in TASKS_FILE
      if (rawTaskData.length < 2 && fs.existsSync(TASKS_FILE)) {
        try {
          const savedData = readJsonFile<{ tasks: any[]; maj?: string } | any[]>(TASKS_FILE, []);
          const persistedList = Array.isArray(savedData) ? savedData : (savedData.tasks || []);
          if (persistedList.length > 0) {
            return res.json({
              success: true,
              type: 'tasks',
              fileId: tasksFileId || savedConfig.tasksFileId || 'persisted_server_data',
              source: 'Base Tâches Serveur synchronisée',
              total: persistedList.length,
              matchedCount: persistedList.filter((t: any) => t.trouve).length,
              clientsCount: Object.keys(clientsIndex).length,
              maj: (savedData as any).maj || majStr,
              tasks: persistedList
            });
          }
        } catch (e: any) {
          console.warn('Erreur lecture TASKS_FILE:', e.message);
        }
      }

      // If no tasks loaded from Drive yet, load the uploaded Eskiflow / Tâches file
      if (rawTaskData.length < 2) {
        const localCandidates = [
          path.resolve(__dirname, 'public/data/eskiflow_taches.csv'),
          path.resolve(__dirname, 'public/assets/aistudio/ESKIFLOW_558524c9'),
          path.resolve(__dirname, 'public/assets/aistudio/ESKIFLOW_02765b79')
        ];
        for (const localPath of localCandidates) {
          if (fs.existsSync(localPath)) {
            try {
              const isCsv = localPath.endsWith('.csv') || !localPath.endsWith('.xlsx');
              const taskWb = isCsv
                ? XLSX.read(fs.readFileSync(localPath, 'utf-8'), { type: 'string' })
                : XLSX.read(fs.readFileSync(localPath), { type: 'buffer' });
              const taskSheetName = taskWb.SheetNames.find((s) => s.toLowerCase().includes('tach')) || taskWb.SheetNames[0];
              const taskSheet = taskWb.Sheets[taskSheetName];
              if (taskSheet) {
                const parsed = XLSX.utils.sheet_to_json(taskSheet, { header: 1 }) as any[][];
                if (parsed.length >= 2) {
                  rawTaskData = parsed;
                  taskSourceUsed = `Fichier Eskiflow (${path.basename(localPath)}) - Feuille ${taskSheetName}`;
                  break;
                }
              }
            } catch (err: any) {
              console.warn(`Erreur lecture ${localPath}:`, err.message);
            }
          }
        }
      }

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      let tasks: any[] = [];
      if (rawTaskData.length >= 2) {
        const tHeads = (rawTaskData[0] || []).map(norm);
        const kId = findCol(tHeads, 'id_tache', 'id');
        const kClientCode = findCol(tHeads, 'code_client', 'client_code', 'code');
        const kTitre = findCol(tHeads, 'titre_tache', 'titre', 'tache');
        const kDesc = findCol(tHeads, 'description', 'desc');
        const kEcheance = findCol(tHeads, 'date_echeance', 'echeance');
        const kStatut = findCol(tHeads, 'statut', 'etat');
        const kDemandeur = findCol(tHeads, 'demandeur');
        const kDateReal = findCol(tHeads, 'date_realisation', 'realisee_le');
        const kRealPar = findCol(tHeads, 'realise_par', 'par');
        const kDateCrea = findCol(tHeads, 'date_creation', 'creation');

        tasks = rawTaskData.slice(1).map((r, idx) => {
          const o: Record<string, any> = {};
          tHeads.forEach((h, i) => { if (h) o[h] = r[i]; });
          const rawCode = kClientCode ? o[kClientCode] : '';
          const code = cleCode(rawCode);
          const unpadded = code.replace(/^0+/, '');
          const c = clientsIndex[code] || clientsIndex[unpadded] || {};
          const isMatched = !!(clientsIndex[code] || clientsIndex[unpadded]);

          const rawStatut = String((kStatut ? o[kStatut] : '') || '').trim();
          let statutStr = rawStatut;
          if (/^termin/i.test(rawStatut)) statutStr = 'Terminée';
          else if (/^en att/i.test(rawStatut)) statutStr = 'En attente';
          else if (/^en ret/i.test(rawStatut)) statutStr = 'En retard';
          const isDone = /^termin/i.test(statutStr) || /fait/i.test(statutStr);
          const echeanceIso = isoDate(kEcheance ? o[kEcheance] : '');
          const dateRealIso = isoDate(kDateReal ? o[kDateReal] : '');

          let eDate: Date | null = null;
          if (echeanceIso) {
            const p = echeanceIso.split('-');
            eDate = new Date(+p[0], +p[1] - 1, +p[2]);
          }
          const isLate = !isDone && !!eDate && eDate < today;
          const etat = isDone ? 'Terminée' : isLate ? 'En retard' : 'En attente';
          const chef = c.chef || String(o['chef'] || o['nom_chef_zone'] || '— Non rattaché —').trim();
          const ecart = isDone && dateRealIso && eDate ? Math.round((new Date(dateRealIso).getTime() - eDate.getTime()) / 864e5) : null;

          return {
            id: String((kId ? o[kId] : '') || `TK-${100 + idx}`),
            code: code || String(rawCode || ''),
            titre: String((kTitre ? o[kTitre] : '') || 'Tâche commerciale').trim(),
            desc: String((kDesc ? o[kDesc] : '') || ''),
            echeance: echeanceIso,
            statut: statutStr || etat,
            demandeur: String((kDemandeur ? o[kDemandeur] : '') || ''),
            dateReal: dateRealIso,
            realisePar: String((kRealPar ? o[kRealPar] : '') || ''),
            dateCreation: isoDate(kDateCrea ? o[kDateCrea] : ''),
            trouve: isMatched,
            chef: chef || '— Non rattaché —',
            cdr: c.cdr || String(o['cdr'] || o['des_delegation'] || ''),
            repr: c.repr || String(o['repr'] || o['nom_rep'] || ''),
            clientNom: c.nom || String(o['client_nom'] || o['raison_social'] || code),
            ca25: c.ca25 || num(o['ca_2025'] || 0),
            ca26: c.ca26 || num(o['ca_2026'] || 0),
            dateInsc: c.dateInsc || '',
            inscrit: !!c.inscrit,
            lat: c.lat || num(o['latitude'] || o['lat'] || 0),
            lng: c.lng || num(o['longitude'] || o['lng'] || 0),
            clientStatut: c.statut || String(o['client_statut'] || ''),
            habillage: c.habillage || String(o['habillage'] || ''),
            nbrFrz: c.nbrFrz || 0,
            activite: c.activite || '',
            routing: c.routing || '',
            gsm: c.gsm || '',
            done: isDone,
            late: isLate,
            etat,
            ecart
          };
        });
      }

      const matchedCount = tasks.filter((t) => t.trouve).length;

      if (tasks.length > 0) {
        writeJsonFile(TASKS_FILE, { tasks, maj: majStr });
        logSyncEvent('tasks', {
          status: 'SUCCESS',
          records: tasks.length,
          matchedCount,
          durationMs: Date.now() - startTasks,
          sourceUsed: taskSourceUsed,
          fileId: effectiveTasksFileId
        });
      } else {
        logSyncEvent('tasks', {
          status: 'ERROR',
          records: 0,
          durationMs: Date.now() - startTasks,
          error: taskErrorMsg || 'Aucune tâche valide trouvée',
          fileId: effectiveTasksFileId
        });
      }

      return res.json({
        success: true,
        type: 'tasks',
        fileId: tasksFileId || CONFIG_DRIVE.CLIENTS_FILE_ID,
        source: taskSourceUsed,
        total: tasks.length,
        matchedCount,
        clientsCount: Object.keys(clientsIndex).length,
        maj: majStr,
        tasks
      });
    }

    // -------------------------------------------------------------
    // CAS 2 : RÉALISATION (Ventes Sell-Out)
    // -------------------------------------------------------------
    if (type === 'realisation') {
      const fileId = (req.query.fileId as string) || CONFIG_DRIVE.REALISATION_FILE_ID;
      const buffer = await downloadDriveFileBuffer(fileId, authHeader);
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });

      const headers = (rawData[0] || []).map(norm);
      const kAnnee = findCol(headers, 'annee', 'exercice');
      const kCode = findCol(headers, 'code_client', 'client_code', 'code');
      const kNom = findCol(headers, 'nom_client', 'raison_social', 'nom');
      const kHt = findCol(headers, 'total_ht', 'montant_ht', 'ht');
      const kFac = findCol(headers, 'num_facture', 'facture', 'num_piece');
      const kMois = findCol(headers, 'mois');
      const kDate = findCol(headers, 'date_facture', 'date');

      const agg: Record<string, number> = {};
      const noms: Record<string, string> = {};

      rawData.slice(1).forEach((r) => {
        const o: Record<string, any> = {};
        headers.forEach((h, i) => { if (h) o[h] = r[i]; });
        if (kAnnee && o[kAnnee] != null) {
          const vA = String(o[kAnnee]).trim();
          if (vA && vA !== '2026' && vA !== '26') return;
        }
        const code = cleCode(kCode ? o[kCode] : '');
        if (!code) return;
        const nom = String(kNom ? o[kNom] || '' : '').trim();
        if (nom) noms[code] = nom;

        let mois = 0;
        if (kMois && o[kMois] != null) mois = num(o[kMois]);
        else if (kDate && o[kDate]) {
          const iso = isoDate(o[kDate]);
          if (iso) mois = parseInt(iso.split('-')[1], 10) || 0;
        }

        const fac = String(kFac ? o[kFac] || '' : '').trim().toUpperCase();
        const pref = fac.slice(0, 3) || 'FAC';
        const amount = kHt ? num(o[kHt]) : 0;
        const key = `${code}|${mois}|${pref}`;
        agg[key] = (agg[key] || 0) + amount;
      });

      const rows: [string, number, string, number][] = Object.keys(agg).map((k) => {
        const p = k.split('|');
        return [p[0], +p[1], p[2], Math.round(agg[k] * 1000) / 1000];
      });

      return res.json({
        success: true,
        type: 'realisation',
        fileId,
        maj: majStr,
        realisation: { rows, noms, maj: majStr }
      });
    }

    // -------------------------------------------------------------
    // CAS 3 : PARC FRIGOS (FREEZER_LISTING)
    // -------------------------------------------------------------
    const startFrigos = Date.now();
    const fileId = (req.query.fileId as string) || CONFIG_DRIVE.FRIGOS_FILE_ID;
    const sheetParam = (req.query.sheet as string) || CONFIG_DRIVE.FRIGOS_SHEET;
    let buffer: Buffer | null = null;
    try {
      buffer = await downloadDriveFileBuffer(fileId, authHeader);
      if (buffer && buffer.length > 10000) {
        try {
          const frzCachePath = path.resolve(__dirname, 'public/data/frigos_cache.xlsx');
          fs.writeFileSync(frzCachePath, buffer);
        } catch {}
      }
    } catch (err: any) {
      console.warn('Erreur download Drive frigos, essai du cache local:', err.message);
      const frzCachePath = path.resolve(__dirname, 'public/data/frigos_cache.xlsx');
      if (fs.existsSync(frzCachePath)) {
        buffer = fs.readFileSync(frzCachePath);
      }
    }
    if (!buffer) {
      throw new Error("Impossible de télécharger le fichier des frigos.");
    }
    const workbook = XLSX.read(buffer, { type: 'buffer' });

    const sheetNames = workbook.SheetNames;
    let targetSheetName = sheetNames.find((s) => s.toLowerCase().trim() === sheetParam.toLowerCase().trim());
    if (!targetSheetName) {
      targetSheetName = sheetNames.find((s) => s.toLowerCase().includes('freezer') || s.toLowerCase().includes('listing') || s.toLowerCase().includes('frigo'));
    }
    if (!targetSheetName) targetSheetName = sheetNames[0];

    const sheet = workbook.Sheets[targetSheetName];
    if (!sheet) {
      return res.status(404).json({ error: `Feuille '${sheetParam}' introuvable dans le classeur.` });
    }

    const rawData: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    if (!rawData || rawData.length < 2) {
      return res.status(400).json({ error: "La feuille ne contient aucune ligne." });
    }

    const headers = (rawData[0] || []).map(norm);
    const idx: Record<string, string | null> = {};
    Object.keys(FRZ_CHAMPS).forEach((k) => {
      idx[k] = findCol(headers, ...FRZ_CHAMPS[k]);
    });

    const frigos: any[] = [];
    for (let r = 1; r < rawData.length; r++) {
      const row = rawData[r];
      if (!row || row.length === 0) continue;

      const o: Record<string, any> = {};
      headers.forEach((h, i) => { if (h) o[h] = row[i]; });

      const serialRaw = idx.serial ? o[idx.serial] : row[0];
      const serial = String(serialRaw == null ? '' : serialRaw).trim();
      if (!serial) continue;

      const item: Record<string, any> = { serial };
      Object.keys(FRZ_CHAMPS).forEach((k) => {
        const colName = idx[k];
        const val = colName ? o[colName] : '';
        if (k.toLowerCase().includes('date')) {
          item[k] = isoDate(val);
        } else if (k === 'codeClient') {
          item[k] = cleCode(val);
        } else {
          item[k] = val == null ? '' : String(val).trim();
        }
      });

      item.score = item.score !== '' ? item.score : '—';
      item.nbScan = item.nbScan !== '' ? num(item.nbScan) : 0;

      // Normalisation du nom officiel du Chef de Zone pour assurer une correspondance parfaite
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
      const colLat = findCol(headers, 'latitude', 'lat');
      const colLng = findCol(headers, 'longitude', 'lng');

      if (colLat && colLng && o[colLat] && o[colLng]) {
        lat = num(o[colLat]);
        lng = num(o[colLng]);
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

      frigos.push(item);
    }

    frigos.sort((a, b) => a.serial.localeCompare(b.serial, 'fr', { numeric: true }));

    logSyncEvent('frigos', {
      status: 'SUCCESS',
      records: frigos.length,
      durationMs: Date.now() - startFrigos,
      sourceUsed: `Google Drive (${fileId} - ${targetSheetName})`,
      fileId
    });

    return res.json({
      success: true,
      type: 'frigos',
      fileId,
      sheet: targetSheetName,
      total: frigos.length,
      maj: majStr,
      frigos
    });
  } catch (err: any) {
    logSyncEvent('frigos', {
      status: 'ERROR',
      records: 0,
      durationMs: typeof startFrigos !== 'undefined' ? Date.now() - startFrigos : 0,
      error: err.message || 'Erreur lors de la synchronisation Google Drive',
      fileId: (req.query.fileId as string) || CONFIG_DRIVE.FRIGOS_FILE_ID
    });

    return res.status(500).json({
      success: false,
      error: err.message || 'Erreur lors de la synchronisation Google Drive'
    });
  }
});

// -------------------------------------------------------------
// SYNC STATUS & AUDIT LOG ENDPOINTS
// -------------------------------------------------------------
app.get('/api/sync-status', (req: Request, res: Response) => {
  try {
    const data = readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
    return res.json({ success: true, ...data });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/sync-status/download', (req: Request, res: Response) => {
  try {
    const data = readJsonFile<SyncStatusData>(SYNC_STATUS_FILE, getInitialSyncStatus());
    const jsonStr = JSON.stringify(data, null, 2);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="journal_synchronisation_eskiflow.json"');
    return res.send(jsonStr);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Téléchargement du journal de synchronisation au format Excel (.xlsx)
app.get('/api/sync-status/excel', (req: Request, res: Response) => {
  try {
    const excelPath = path.resolve(DATA_DIR, 'journal_synchro_eskiflow.xlsx');
    // Si le fichier n'existe pas encore, le générer immédiatement
    if (!fs.existsSync(excelPath)) {
      writeSyncExcel();
    }
    if (!fs.existsSync(excelPath)) {
      return res.status(404).json({
        error: 'Fichier Excel non encore généré. Attendez la prochaine synchronisation ou rechargez les données.'
      });
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="journal_synchro_eskiflow.xlsx"');
    return res.sendFile(excelPath);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// APPSHEET INTEGRATION ENDPOINTS
// -------------------------------------------------------------
app.post('/api/appsheet/webhook', (req: Request, res: Response) => {
  try {
    const payload = req.body;
    console.log('[AppSheet Webhook] Données reçues :', JSON.stringify(payload).slice(0, 300));

    // Support des formats de payload AppSheet (objet unique ou { Rows: [...] })
    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.Rows)
      ? payload.Rows
      : [payload];

    const now = new Date();
    const z = (n: number) => ('0' + n).slice(-2);
    const majStr = `${z(now.getDate())}/${z(now.getMonth() + 1)}/${now.getFullYear()} ${z(now.getHours())}:${z(now.getMinutes())}`;

    // Persister les nouvelles tâches ou modifications dans data/tasks.json
    const saved = readJsonFile<{ tasks: any[]; maj?: string } | any[]>(TASKS_FILE, []);
    const existingTasks: any[] = Array.isArray(saved) ? saved : (saved.tasks || []);

    let addedCount = 0;
    rows.forEach((r: any) => {
      if (!r) return;
      const tid = String(r.ID_Tache || r.id || r.Id || r.ID || '').trim();
      if (!tid) return;
      const existingIdx = existingTasks.findIndex((t) => t.id === tid);
      const newTask = {
        id: tid,
        code: String(r.Code_Client || r.code || r.Code || '').trim(),
        titre: String(r.Titre_Tache || r.titre || r.Titre || 'Tâche commerciale').trim(),
        desc: String(r.Description || r.desc || '').trim(),
        echeance: isoDate(r.Date_Echeance || r.echeance),
        statut: String(r.Statut || r.statut || 'En attente').trim(),
        demandeur: String(r.demandeur || r.Demandeur || '').trim(),
        dateReal: isoDate(r.Date_Realisation || r.dateReal),
        realisePar: String(r.Realise_Par || r.realisePar || '').trim(),
        dateCreation: isoDate(r.Date_Creation || r.dateCreation || new Date()),
        chef: String(r.Chef || r.chef || r.nom_chef_zone || '— Non rattaché —').trim(),
        cdr: String(r.Cdr || r.cdr || r.delegation || '').trim(),
        repr: String(r.Repr || r.repr || '').trim(),
        clientNom: String(r.Client_Nom || r.clientNom || r.raison_social || '').trim(),
        trouve: true
      };
      if (existingIdx >= 0) {
        existingTasks[existingIdx] = { ...existingTasks[existingIdx], ...newTask };
      } else {
        existingTasks.unshift(newTask);
        addedCount++;
      }
    });

    writeJsonFile(TASKS_FILE, { tasks: existingTasks, maj: majStr });

    return res.json({
      success: true,
      message: 'Données AppSheet réceptionnées et enregistrées avec succès dans les tâches Eskiflow',
      timestamp: new Date().toISOString(),
      receivedCount: rows.length,
      addedCount,
      sample: rows[0] || null
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err.message || 'Erreur de réception du webhook AppSheet'
    });
  }
});

app.get('/api/appsheet/info', (_req: Request, res: Response) => {
  return res.json({
    app: 'Eskiflow Task Dashboard',
    status: 'ready',
    webhookEndpoint: '/api/appsheet/webhook',
    supportedMethods: ['POST'],
    driveSources: CONFIG_DRIVE,
    help: 'Connectez AppSheet soit en pointant directement sur le Google Sheet Drive, soit via Automation Webhook POST.'
  });
});

// =========================================================================
// ENDPOINTS PERSISTANTS DE SYNCHRONISATION DES TÂCHES
// =========================================================================
app.get('/api/tasks', (_req: Request, res: Response) => {
  const saved = readJsonFile<{ tasks: any[]; maj?: string } | any[]>(TASKS_FILE, []);
  const list = Array.isArray(saved) ? saved : (saved.tasks || []);
  const maj = (saved as any)?.maj || '';
  return res.json({ success: true, tasks: list, maj });
});

app.post('/api/tasks', (req: Request, res: Response) => {
  const { tasks, maj } = req.body;
  if (Array.isArray(tasks)) {
    const now = new Date();
    const z = (n: number) => ('0' + n).slice(-2);
    const majStr = maj || `${z(now.getDate())}/${z(now.getMonth() + 1)}/${now.getFullYear()} ${z(now.getHours())}:${z(now.getMinutes())}`;
    writeJsonFile(TASKS_FILE, { tasks, maj: majStr });
    return res.json({ success: true, count: tasks.length });
  }
  return res.status(400).json({ error: 'Format invalide' });
});

app.post('/api/config/tasks-file-id', (req: Request, res: Response) => {
  const { tasksFileId } = req.body;
  const cfg = readJsonFile<Record<string, any>>(CONFIG_FILE, {});
  cfg.tasksFileId = String(tasksFileId || '').trim();
  writeJsonFile(CONFIG_FILE, cfg);
  return res.json({ success: true, tasksFileId: cfg.tasksFileId });
});

// Passwords
app.get('/api/auth/passwords', (_req: Request, res: Response) => {
  const passwords = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
  return res.json({ passwords });
});

app.post('/api/auth/set-password', (req: Request, res: Response) => {
  const { email, passwordHash } = req.body;
  if (!email || !passwordHash) {
    return res.status(400).json({ error: 'Email et passwordHash requis' });
  }
  const emailLower = String(email).trim().toLowerCase();
  const passwords = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
  passwords[emailLower] = passwordHash;
  writeJsonFile(PASSWORDS_FILE, passwords);
  return res.json({ success: true, email: emailLower });
});

app.post('/api/auth/reset-password', (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Email requis' });
  }
  const emailLower = String(email).trim().toLowerCase();
  const passwords = readJsonFile<Record<string, string>>(PASSWORDS_FILE, {});
  delete passwords[emailLower];
  writeJsonFile(PASSWORDS_FILE, passwords);
  return res.json({ success: true, email: emailLower, defaultPassword: 'vilavi2026' });
});

// CDZ Permissions
app.get('/api/auth/cdz-permissions', (_req: Request, res: Response) => {
  const permissions = readJsonFile<Record<string, any> | null>(PERMISSIONS_FILE, null);
  return res.json({ permissions });
});

app.post('/api/auth/cdz-permissions', (req: Request, res: Response) => {
  const { permissions } = req.body;
  if (!permissions) {
    return res.status(400).json({ error: 'Permissions requises' });
  }
  writeJsonFile(PERMISSIONS_FILE, permissions);
  return res.json({ success: true });
});

// Managers List
app.get('/api/auth/managers', (_req: Request, res: Response) => {
  const managers = readJsonFile<any[] | null>(MANAGERS_FILE, null);
  return res.json({ managers });
});

app.post('/api/auth/managers', (req: Request, res: Response) => {
  const { managers } = req.body;
  if (!Array.isArray(managers)) {
    return res.status(400).json({ error: 'Liste de managers requise' });
  }
  writeJsonFile(MANAGERS_FILE, managers);
  return res.json({ success: true });
});

// Endpoint Agent IA avec support Gemini
app.post('/api/ai/ask', async (req: Request, res: Response) => {
  try {
    const { question, metricsSummary } = req.body;
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ error: 'No API key configured' });
    }
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Tu es l'Agent IA d'EskiFlow, le dashboard de suivi opérationnel de Vilavi (Eskimo / Paname).
Données actuelles en direct du dashboard :
${JSON.stringify(metricsSummary, null, 2)}

Question posée par l'utilisateur : "${question}"

Directives :
1. Réponds de façon claire, structurée et précise avec les chiffres exacts.
2. Si la question est posée en Derja tunisien, réponds en français bienveillant avec une touche de derja chaleureuse.
3. Mets en avant les points clés (retards, réalisations, alertes).`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt
    });
    return res.json({ text: response.text });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Start Express server with Vite middleware in development or static dist in production
async function startServer() {
  const isDev = process.env.npm_lifecycle_event === 'dev' || process.env.NODE_ENV === 'development';
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  const isProd = !isDev && (process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start' || fs.existsSync(distIndex));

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
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Serveur prêt sur http://0.0.0.0:${PORT} (mode: ${isProd ? 'production' : 'development'})`);
  });
}

startServer();
