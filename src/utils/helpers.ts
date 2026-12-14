import type { FrigoFilters, FrigoInventaireItem, FrigoItem, PieceRechangeDispo, StatutFrigoInventaire } from '../types/task';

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

function normDiagVal(v: unknown): string {
  return String(v == null ? '' : v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export const INVENTAIRE_SPARE_PART_LABELS: ReadonlyArray<{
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

/**
 * Calcule Nb_Bon, Nb_Neuf, Nb_NR, Critique_OK, Statut_Frigo et les pièces de rechange disponibles (si Irréparable)
 * selon la formule AppSheet officielle sur les 15 points de contrôle.
 */
export function computeInventaireStatutFrigo(item: FrigoInventaireItem): FrigoInventaireItem {
  const ext = item.diagExterne || ({} as FrigoInventaireItem['diagExterne']);
  const intl = item.diagInterne || ({} as FrigoInventaireItem['diagInterne']);

  const allVals = [
    ext.vitre, ext.cles, ext.roues, ext.carrosserie, ext.poignees, ext.cacheMoteur, ext.afficheur, ext.led,
    intl.compresseur, intl.bouchage, intl.transformateur, intl.cable, intl.fuite, intl.thermostat, intl.panneElec
  ];

  let nbBonEtat = 0;
  let nbNeuf = 0;
  let nbNonReparable = 0;
  let nbUrgent = 0;
  let nbPlanifier = 0;

  const isBonOuNeuf = (d: string) => d === 'en bon etat' || d === 'bon etat' || d === 'neuf';

  for (const raw of allVals) {
    const d = normDiagVal(raw);
    if (!d) continue;
    if (d === 'non reparable' || d.includes('non reparable')) {
      nbNonReparable++;
    } else if (d.includes('urgent')) {
      nbUrgent++;
    } else if (d.includes('planifier')) {
      nbPlanifier++;
    } else if (isBonOuNeuf(d)) {
      nbBonEtat++;
      if (d === 'neuf') nbNeuf++;
    }
  }

  const fuiteNorm = normDiagVal(intl.fuite);
  const compNorm = normDiagVal(intl.compresseur);
  const bouchNorm = normDiagVal(intl.bouchage);

  const critiqueOk =
    isBonOuNeuf(fuiteNorm) &&
    !compNorm.includes('non reparable') &&
    !bouchNorm.includes('non reparable');

  let statutFrigo: StatutFrigoInventaire;
  if (nbNeuf === 15) statutFrigo = 'Neuf';
  else if (nbNonReparable === 15) statutFrigo = 'Ferraille';
  else if (nbBonEtat === 15) statutFrigo = 'Disponible';
  else if (critiqueOk) statutFrigo = 'À réparer';
  else if (nbBonEtat === 0) statutFrigo = 'Ferraille';
  else statutFrigo = 'Irréparable';

  const piecesRechange: PieceRechangeDispo[] = [];
  if (statutFrigo === 'Irréparable') {
    for (const part of INVENTAIRE_SPARE_PART_LABELS) {
      const rawVal = part.group === 'ext'
        ? (ext as Record<string, string>)[part.key]
        : (intl as Record<string, string>)[part.key];
      const d = normDiagVal(rawVal);
      if (d === 'neuf') {
        piecesRechange.push({ key: part.key, label: part.label, etat: 'Neuf' });
      } else if (d === 'en bon etat' || d === 'bon etat') {
        piecesRechange.push({ key: part.key, label: part.label, etat: 'En bon état' });
      }
    }
  }

  return {
    ...item,
    nbBonEtat,
    nbNeuf,
    nbNonReparable,
    nbUrgent,
    nbPlanifier,
    critiqueOk,
    statutFrigo,
    piecesRechange
  };
}
