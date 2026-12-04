import type { FrigoFilters, FrigoItem } from '../types/task';

/**
 * Échappe les caractères HTML spéciaux pour prévenir les injections XSS (notamment dans Leaflet).
 */
export function escapeHtml(s: unknown): string {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formate un nombre entier selon les conventions françaises.
 */
export function fmt(n: number): string {
  const safe = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Math.round(safe).toLocaleString('fr-FR');
}

/**
 * Calcule un pourcentage arrondi (retourne 0 si le dénominateur est nul).
 */
export function pct(a: number, b: number): number {
  return b ? Math.round((a * 100) / b) : 0;
}

/**
 * Formate une date ISO (YYYY-MM-DD) en format français (DD/MM/YYYY).
 */
export function frDate(s?: string): string {
  if (!s) return '—';
  const trimmed = String(s).trim();
  if (!trimmed) return '—';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10).split('-').reverse().join('/');
  }
  return trimmed;
}

/**
 * Normalise le libellé officiel du Chef de Zone.
 */
export function normalizeChefZoneName(raw?: string): string {
  const czRaw = String(raw || '').trim();
  const czUpper = czRaw.toUpperCase();
  if (czUpper.includes('BOUK') || czUpper.includes('TARAK')) return 'BOUKOTTAYA TAREK';
  if (czUpper.includes('EZZAR')) return 'EZZAR SAMI';
  if (czUpper.includes('DABEGHI') || czUpper.includes('DEBEGHI')) return 'DABEGHI LOTFI';
  if (czUpper.includes('JOUINI')) return 'JOUINI MOHAMED';
  if (czUpper.includes('HASNAOUI')) return 'MOURAD HASNAOUI';
  if (czUpper.includes('SOUDANI')) return 'SOUDANI FAHMI';
  if (czUpper.includes('CHOUCHENE')) return 'CHOUCHENE ABDELMAJID';
  return czRaw;
}

/**
 * Normalise les champs dérivés d'un frigo (notamment chefZone).
 */
export function normalizeFrigo(f: FrigoItem): FrigoItem {
  return {
    ...f,
    chefZone: normalizeChefZoneName(f.chefZone)
  };
}

/**
 * Applique les filtres multi-critères sur la liste des frigos.
 */
export function filterFrigos(frigos: FrigoItem[], filters: FrigoFilters): FrigoItem[] {
  const q = (filters.zSerial || '').trim().toLowerCase();
  const {
    zStatuts = [],
    zAnnees = [],
    zContrats = [],
    zReps = [],
    zSups = [],
    zChefs = [],
    zRisques = [],
    zActions = []
  } = filters;

  return frigos.filter((f) => {
    if (q && !String(f.serial).toLowerCase().includes(q)) return false;
    if (zStatuts.length > 0 && !zStatuts.includes(f.statutFrz)) return false;
    if (zAnnees.length > 0 && !zAnnees.includes(f.annee)) return false;
    if (zContrats.length > 0 && !zContrats.includes(f.contrat)) return false;
    if (zReps.length > 0 && !zReps.includes(f.nomRep)) return false;
    if (zSups.length > 0 && !zSups.includes(f.superviseur)) return false;
    if (zChefs.length > 0 && !zChefs.includes(f.chefZone)) return false;
    if (zRisques.length > 0 && !zRisques.includes(f.risque)) return false;
    if (zActions.length > 0 && !zActions.includes(f.actions)) return false;
    return true;
  });
}
