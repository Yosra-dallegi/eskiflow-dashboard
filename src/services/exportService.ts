import type { TaskItem, FrigoItem, VisiteClientRow, FrigoInventaireItem } from '../types/task';
import { frDate, pct, computeInventaireStatutFrigo } from '../utils/helpers';

export interface ExportResult {
  ok: boolean;
  message?: string;
}

const fr = (s?: string) => (s ? frDate(s) : '');

export async function exportTasksExcel(list: TaskItem[]): Promise<ExportResult> {
  if (!list.length) {
    return { ok: false, message: 'Aucune tâche à exporter avec les filtres actuels.' };
  }
  const XLSX = await import('xlsx');

  const detail = list.slice().sort((a, b) => (a.echeance || '').localeCompare(b.echeance || '')).map(t => ({
    'ID tâche': t.id,
    'Code client': t.code,
    'Client': t.clientNom,
    'Chef de zone': t.chef,
    'Délégation': t.cdr,
    'Représentant': t.repr,
    'Tâche': t.titre,
    'Échéance': fr(t.echeance),
    'État': t.etat,
    'Date réalisation': fr(t.dateReal),
    'Réalisé par': t.realisePar,
    'Demandeur': t.demandeur,
    'Écart vs échéance (j)': t.ecart == null ? '' : t.ecart,
    'CA 2026': Math.round(t.ca26 || 0),
    'Inscription FID': t.inscrit ? 'Oui' : 'Non',
    'Date inscription': fr(t.dateInsc),
    'Latitude': t.lat || '',
    'Longitude': t.lng || ''
  }));

  const agg = (keyFn: (t: TaskItem) => string, label: string) => {
    const m: Record<string, { total: number; done: number; wait: number; late: number; ca: number }> = {};
    list.forEach(t => {
      const k = keyFn(t) || '—';
      if (!m[k]) m[k] = { total: 0, done: 0, wait: 0, late: 0, ca: 0 };
      m[k].total++;
      if (t.done) m[k].done++;
      else if (t.late) m[k].late++;
      else m[k].wait++;
      m[k].ca += t.ca26 || 0;
    });

    return Object.keys(m).sort((a, b) => m[b].total - m[a].total).map(k => ({
      [label]: k,
      'Total': m[k].total,
      'Terminées': m[k].done,
      'En attente': m[k].wait,
      'En retard': m[k].late,
      'Taux de réalisation (%)': pct(m[k].done, m[k].total),
      'CA 2026 clients': Math.round(m[k].ca)
    }));
  };

  const wb = XLSX.utils.book_new();
  const add = (rows: any[], name: string) => {
    if (!rows.length) return;
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = Object.keys(rows[0]).map(k => ({ wch: Math.max(12, k.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };

  add(detail, 'Détail');
  add(agg(t => t.chef, 'Chef de zone'), 'Par chef de zone');
  add(agg(t => t.titre, 'Tâche'), 'Par tâche');

  const d = new Date();
  const z = (n: number) => ('0' + n).slice(-2);
  const fileName = `Taches_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { ok: true, message: `Export Excel téléchargé (${fileName}).` };
}

export const FRZ_LIBELLES: Record<string, string> = {
  serial: 'SERIALNUMBER',
  codeClient: 'Code client',
  nomClient: 'Nom client',
  habillage: 'Habillage',
  usage: 'Usage',
  statutFrz: 'Statut FRZ',
  annee: 'Année',
  map: 'Map',
  nbFrz: 'Nb FRZ',
  datePremFact: 'Date première facture',
  dateDerFact: 'Date dernière facture',
  nbScan: 'Nb scan',
  dateDernScan: 'Date dernier scan',
  confFrzGps: 'Conf. FRZ GPS',
  gpsVisit: 'GPS visite',
  confClt: 'Conf. client',
  contrat: 'Contrat',
  date: 'Date',
  statut: 'Statut',
  classe: 'Classe',
  codeRep: 'Code représentant',
  nomRep: 'Représentant',
  superviseur: 'Superviseur',
  chefZone: 'Chef de zone',
  score: 'Score',
  risque: 'Statut risque',
  actions: 'Actions',
  impactScan: 'Impact Scan',
  impactActivation: 'Impact Activation',
  impactRythmeVente: 'Impact Rythme vente',
  impactStatut: 'Impact Statut',
  impactDetection: 'Impact Détection',
  impactGps: 'Impact GPS',
  impactContrat: 'Impact Contrat'
};

const FRZ_DATES = ['datePremFact', 'dateDerFact', 'dateDernScan', 'date'];

export async function exportFrigosExcel(frigoList: FrigoItem[]): Promise<ExportResult> {
  if (!frigoList.length) {
    return { ok: false, message: 'Aucun frigo à exporter avec les filtres actuels.' };
  }
  const XLSX = await import('xlsx');

  const cols = Object.keys(FRZ_LIBELLES);
  const rows = frigoList.map(f => {
    const o: Record<string, any> = {};
    cols.forEach(k => {
      const val = (f as any)[k];
      o[FRZ_LIBELLES[k]] = FRZ_DATES.indexOf(k) > -1 ? fr(val) : (val == null ? '' : val);
    });
    return o;
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = cols.map(k => ({ wch: Math.max(12, FRZ_LIBELLES[k].length + 2) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Frigos');

  const d = new Date();
  const z = (n: number) => ('0' + n).slice(-2);
  const fileName = `Frigos_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { ok: true, message: `Export Excel téléchargé (${fileName}).` };
}

export async function exportVisitesReconciliationExcel(rows: VisiteClientRow[]): Promise<ExportResult> {
  if (!rows.length) {
    return { ok: false, message: 'Aucun client à exporter avec les filtres actuels.' };
  }
  const XLSX = await import('xlsx');

  const sheetClients = rows.map((r) => ({
    'Code Client': r.code,
    'Raison Sociale': r.nom,
    'Statut Base Client': r.statutClient || '—',
    'Présent Base Client': r.inBaseClient ? 'Oui' : 'Non',
    'Chef de Zone': r.chef || '—',
    'Superviseur': r.superviseur || '—',
    'Délégation': r.cdr || '—',
    'Représentant': r.repr || '—',
    'Activité': r.activite || '—',
    'Classe': r.classe || '—',
    'Nb Frigos': r.nbrFrz || 0,
    'CA 2026 (TND)': Math.round(r.ca26 || 0),
    'Nb Visites Total': r.nbVisites,
    'Visites Sur Site (Conforme)': r.nbSurSite,
    'Visites Hors Zone': r.nbHorsZone,
    'Visites Sans GPS (0,0)': r.nbSansGps,
    'Taux Conformité GPS (%)': r.tauxConformite == null ? 'N/A' : r.tauxConformite,
    'Statut Conformité': r.statutConformite,
    'Première Visite': fr(r.premiereVisite),
    'Dernière Visite': fr(r.derniereVisite),
    'Visiteurs': r.visiteursSummary.map((v) => `${v.nom} (${v.total})`).join(', ')
  }));

  const detailVisites: Record<string, any>[] = [];
  rows.forEach((r) => {
    r.visites.forEach((v) => {
      detailVisites.push({
        'Code Client': r.code,
        'Raison Sociale': r.nom,
        'Chef de Zone': r.chef,
        'ID Visite': v.id,
        'Date Visite': fr(v.date),
        'Statut GPS': v.statutGps,
        'Position Pointage': v.positionRaw,
        'Visiteur': v.visiteurNom,
        'Email Visiteur': v.visiteurEmail
      });
    });
  });

  const byChef: Record<string, { clients: number; visitesClients: number; nonVisites: number; totalVisites: number; surSite: number; horsZone: number }> = {};
  rows.forEach((r) => {
    const k = r.chef || '— Non rattaché —';
    if (!byChef[k]) byChef[k] = { clients: 0, visitesClients: 0, nonVisites: 0, totalVisites: 0, surSite: 0, horsZone: 0 };
    byChef[k].clients++;
    if (r.nbVisites > 0) byChef[k].visitesClients++;
    else byChef[k].nonVisites++;
    byChef[k].totalVisites += r.nbVisites;
    byChef[k].surSite += r.nbSurSite;
    byChef[k].horsZone += r.nbHorsZone;
  });

  const sheetChef = Object.keys(byChef)
    .sort((a, b) => byChef[b].totalVisites - byChef[a].totalVisites)
    .map((k) => ({
      'Chef de Zone': k,
      'Total Clients Base': byChef[k].clients,
      'Clients Visités': byChef[k].visitesClients,
      'Clients Non Visités': byChef[k].nonVisites,
      'Couverture Base (%)': pct(byChef[k].visitesClients, byChef[k].clients),
      'Total Visites': byChef[k].totalVisites,
      'Sur Site (Conforme)': byChef[k].surSite,
      'Hors Zone': byChef[k].horsZone,
      'Conformité GPS (%)': pct(byChef[k].surSite, byChef[k].totalVisites)
    }));

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(sheetClients);
  ws1['!cols'] = Object.keys(sheetClients[0]).map((k) => ({ wch: Math.max(14, k.length + 2) }));
  XLSX.utils.book_append_sheet(wb, ws1, 'Rapprochement Clients');

  if (sheetChef.length > 0) {
    const wsChef = XLSX.utils.json_to_sheet(sheetChef);
    wsChef['!cols'] = Object.keys(sheetChef[0]).map((k) => ({ wch: Math.max(16, k.length + 2) }));
    XLSX.utils.book_append_sheet(wb, wsChef, 'Synthèse par Zone');
  }

  if (detailVisites.length > 0) {
    const wsDet = XLSX.utils.json_to_sheet(detailVisites);
    wsDet['!cols'] = Object.keys(detailVisites[0]).map((k) => ({ wch: Math.max(14, k.length + 2) }));
    XLSX.utils.book_append_sheet(wb, wsDet, 'Détail Visites');
  }

  const d = new Date();
  const z = (n: number) => ('0' + n).slice(-2);
  const fileName = `Conformite_Visites_Clients_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { ok: true, message: `Export Excel téléchargé (${fileName}).` };
}

export async function exportInventaireExcel(items: FrigoInventaireItem[]): Promise<ExportResult> {
  if (!items.length) {
    return { ok: false, message: 'Aucun inventaire frigo à exporter avec les filtres actuels.' };
  }
  const XLSX = await import('xlsx');

  const normalizedItems = items.map(computeInventaireStatutFrigo);

  const detailRows = normalizedItems.map((it) => ({
    'ID Inventaire': it.id,
    'Date': fr(it.date),
    'Heure': it.heure || '',
    'Dépôt': it.depot || '—',
    'N° Série': it.serial || '—',
    'Habillage': it.habillage || '—',
    'Statut Frigo (Calculé)': it.statutFrigo || '—',
    'Critique_OK': it.critiqueOk ? 'Oui' : 'Non',
    'Nb_Bon (/15)': it.nbBonEtat,
    'Nb_Neuf (/15)': it.nbNeuf ?? 0,
    'Nb_NR (/15)': it.nbNonReparable,
    'Nb À planifier': it.nbPlanifier,
    'Nb Urgent': it.nbUrgent,
    'Pièces de rechange dispo (Irréparable)':
      it.statutFrigo === 'Irréparable'
        ? (it.piecesRechange || [])
            .map((p) => (p.etat === 'Neuf' ? `${p.label} (Neuf)` : p.label))
            .join(', ') || 'Aucune'
        : '',
    'État Global': it.etatGlobal,
    'Statut Déclaré (Feuille)': it.statut || '—',
    'Contrôleur': it.utilisateur || '—',
    'Vitre': it.diagExterne?.vitre || '—',
    'Clés': it.diagExterne?.cles || '—',
    'Roues': it.diagExterne?.roues || '—',
    'Carrosserie': it.diagExterne?.carrosserie || '—',
    'Poignées': it.diagExterne?.poignees || '—',
    'Cache Moteur': it.diagExterne?.cacheMoteur || '—',
    'Afficheur': it.diagExterne?.afficheur || '—',
    'LED': it.diagExterne?.led || '—',
    'Compresseur': it.diagInterne?.compresseur || '—',
    'Bouchage': it.diagInterne?.bouchage || '—',
    'Transformateur': it.diagInterne?.transformateur || '—',
    'Câble': it.diagInterne?.cable || '—',
    'Fuite': it.diagInterne?.fuite || '—',
    'Thermostat': it.diagInterne?.thermostat || '—',
    'Panne Électrique': it.diagInterne?.panneElec || '—',
    'Image': it.image || ''
  }));

  const byDepot: Record<string, {
    total: number;
    neuf: number;
    disponible: number;
    aReparer: number;
    irreparable: number;
    ferraille: number;
  }> = {};
  for (const it of normalizedItems) {
    const k = it.depot || '—';
    if (!byDepot[k]) {
      byDepot[k] = { total: 0, neuf: 0, disponible: 0, aReparer: 0, irreparable: 0, ferraille: 0 };
    }
    byDepot[k].total++;
    if (it.statutFrigo === 'Neuf') byDepot[k].neuf++;
    else if (it.statutFrigo === 'Disponible') byDepot[k].disponible++;
    else if (it.statutFrigo === 'À réparer') byDepot[k].aReparer++;
    else if (it.statutFrigo === 'Irréparable') byDepot[k].irreparable++;
    else byDepot[k].ferraille++;
  }

  const summaryRows = Object.keys(byDepot)
    .sort((a, b) => byDepot[b].total - byDepot[a].total)
    .map((k) => ({
      'Dépôt': k,
      'Total Contrôlés': byDepot[k].total,
      'Neuf': byDepot[k].neuf,
      'Disponible': byDepot[k].disponible,
      'À réparer': byDepot[k].aReparer,
      'Irréparable': byDepot[k].irreparable,
      'Ferraille': byDepot[k].ferraille,
      'Taux Opérationnel (%)': pct(byDepot[k].neuf + byDepot[k].disponible, byDepot[k].total)
    }));

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(detailRows);
  ws1['!cols'] = Object.keys(detailRows[0]).map((k) => ({ wch: Math.max(13, k.length + 2) }));
  XLSX.utils.book_append_sheet(wb, ws1, 'Inventaire Frigos');

  if (summaryRows.length > 0) {
    const ws2 = XLSX.utils.json_to_sheet(summaryRows);
    ws2['!cols'] = Object.keys(summaryRows[0]).map((k) => ({ wch: Math.max(14, k.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws2, 'Synthèse par Dépôt');
  }

  const d = new Date();
  const z = (n: number) => ('0' + n).slice(-2);
  const fileName = `Inventaire_Frigos_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { ok: true, message: `Export Excel téléchargé (${fileName}).` };
}

