import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import {
  Lock,
  ShieldCheck,
  MapPin,
  Eye,
  Calendar,
  User,
  Users,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Download,
  RefreshCw,
  Check,
  AlertTriangle,
  X,
  ExternalLink,
  Navigation,
  Search,
  TrendingUp
} from 'lucide-react';
import { VisiteData, VisiteClientRow, VisiteItem } from '../types/task';
import { getCdzForSupervisor, EMAIL_TO_NAME } from '../data/cdzHierarchy';
import { exportVisitesReconciliationExcel } from '../services/exportService';

ChartJS.register(...registerables);

interface VisitesTabProps {
  visiteData: VisiteData;
  isLoading: boolean;
  onRefresh: () => void;
  vDateFrom: string;
  vDateTo: string;
  vChefs: string[];
  vCdrs: string[];
  vReps: string[];
  vStatutsClient: string[];
  vClasses: string[];
  vConformites: string[];
  vVisiteurs: string[];
  vSearch: string;
  onQuickFilterConformite?: (val: string[]) => void;
}

const NUDE_COLORS = {
  contour: '#2B211B',
  espresso: '#231B16',
  mocha: '#6E5A4F',
  canvas: '#F6EFE8',
  ivory: '#FDF9F5',
  sand: '#F3E8DE',
  latte: '#EFE2D3',
  blush: '#F4E2DC',
  sageNude: '#E7EDE4',
  clay: '#F1D4CE',
  ok: '#4F775C',
  partial: '#C89248',
  ko: '#B55349',
  unvisited: '#B9A89B'
};

const fmt = (n: number) => Math.round(n || 0).toLocaleString('fr-FR');
const pct = (a: number, b: number) => (b ? Math.round((a * 100) / b) : 0);
const frDate = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s || '—');

function resolveVisitorDisplayName(email: string, fallbackName?: string): string {
  const lower = (email || '').trim().toLowerCase();
  if (!lower) return fallbackName || 'Non renseigné';
  if (EMAIL_TO_NAME[lower]) return EMAIL_TO_NAME[lower];
  return (
    fallbackName ||
    lower
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (l) => l.toUpperCase())
  );
}

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number | null {
  if (!lat1 || !lng1 || !lat2 || !lng2) return null;
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function formatDistance(meters: number | null): string {
  if (meters == null) return '—';
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export const VisitesTab: React.FC<VisitesTabProps> = ({
  visiteData,
  isLoading,
  onRefresh,
  vDateFrom,
  vDateTo,
  vChefs,
  vCdrs,
  vReps,
  vStatutsClient,
  vClasses,
  vConformites,
  vVisiteurs,
  vSearch,
  onQuickFilterConformite
}) => {
  const [selectedClient, setSelectedClient] = useState<VisiteClientRow | null>(null);
  const [sortBy, setSortBy] = useState<'nbVisites' | 'taux' | 'ca26' | 'derniereVisite' | 'nom'>('nbVisites');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [showZoneSummary, setShowZoneSummary] = useState<boolean>(true);

  const chartGpsRef = useRef<HTMLCanvasElement | null>(null);
  const chartConfRef = useRef<HTMLCanvasElement | null>(null);
  const chartVisitorRef = useRef<HTMLCanvasElement | null>(null);
  const chartChefRef = useRef<HTMLCanvasElement | null>(null);

  const chartGpsInst = useRef<ChartJS | null>(null);
  const chartConfInst = useRef<ChartJS | null>(null);
  const chartVisitorInst = useRef<ChartJS | null>(null);
  const chartChefInst = useRef<ChartJS | null>(null);

  // 1. Filtrer d'abord les visites par Période (Du/Au) et Visiteur
  const filteredRawVisites = useMemo(() => {
    const hasVisiteurFilter = vVisiteurs.length > 0;
    const visSet = new Set(vVisiteurs.map((v) => v.trim().toLowerCase()));
    return (visiteData.visites || []).filter((v) => {
      if (vDateFrom && (!v.date || v.date < vDateFrom)) return false;
      if (vDateTo && (!v.date || v.date > vDateTo)) return false;
      if (hasVisiteurFilter) {
        const displayName = resolveVisitorDisplayName(v.visiteurEmail, v.visiteurNom).toLowerCase();
        const emailLower = (v.visiteurEmail || '').toLowerCase();
        if (!visSet.has(emailLower) && !visSet.has(displayName)) return false;
      }
      return true;
    });
  }, [visiteData.visites, vDateFrom, vDateTo, vVisiteurs]);

  // 2. Regroupement par Client & Rapprochement Base Client <-> Visite Client
  const allReconciledRows = useMemo<VisiteClientRow[]>(() => {
    const visitsByCode: Record<string, VisiteItem[]> = {};
    for (const v of filteredRawVisites) {
      const c = String(v.codeClient || '').trim();
      if (!c) continue;
      if (!visitsByCode[c]) visitsByCode[c] = [];
      visitsByCode[c].push(v);
    }

    const rows: VisiteClientRow[] = [];
    const matchedCodes = new Set<string>();

    const buildRow = (
      code: string,
      base: {
        nom: string;
        chef: string;
        superviseur: string;
        cdr: string;
        repr: string;
        activite: string;
        classe: string;
        statutClient: string;
        ca25: number;
        ca26: number;
        nbrFrz: number;
        routing: string;
        dateDernFact: string;
        clientLat: number;
        clientLng: number;
        inBaseClient: boolean;
      },
      clientVisits: VisiteItem[]
    ): VisiteClientRow => {
      const sortedVisits = [...clientVisits].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const nbVisites = sortedVisits.length;
      let nbSurSite = 0;
      let nbHorsZone = 0;
      let nbSansGps = 0;
      let premiereVisite = '';
      let derniereVisite = '';

      const visMap: Record<string, { email: string; nom: string; total: number; surSite: number; horsZone: number }> = {};

      for (const vis of sortedVisits) {
        if (vis.statutGps === 'Sur site') nbSurSite++;
        else if (vis.statutGps === 'Hors zone') nbHorsZone++;
        if (!vis.hasCoords) nbSansGps++;
        if (vis.date) {
          if (!premiereVisite || vis.date < premiereVisite) premiereVisite = vis.date;
          if (!derniereVisite || vis.date > derniereVisite) derniereVisite = vis.date;
        }
        const vEmail = (vis.visiteurEmail || '').toLowerCase() || 'inconnu';
        const vNom = resolveVisitorDisplayName(vis.visiteurEmail, vis.visiteurNom);
        if (!visMap[vEmail]) {
          visMap[vEmail] = { email: vEmail, nom: vNom, total: 0, surSite: 0, horsZone: 0 };
        }
        visMap[vEmail].total++;
        if (vis.statutGps === 'Sur site') visMap[vEmail].surSite++;
        else if (vis.statutGps === 'Hors zone') visMap[vEmail].horsZone++;
      }

      const tauxConformite = nbVisites > 0 ? Math.round((nbSurSite / nbVisites) * 100) : null;
      let statutConformite: VisiteClientRow['statutConformite'] = 'Non visité';
      if (nbVisites > 0) {
        if (nbSurSite === nbVisites) statutConformite = 'Conforme (Sur site)';
        else if (nbSurSite > 0) statutConformite = 'Partiellement conforme';
        else statutConformite = 'Non conforme (Hors zone)';
      }

      const visiteursSummary = Object.values(visMap).sort((a, b) => b.total - a.total);

      return {
        code,
        ...base,
        nbVisites,
        nbSurSite,
        nbHorsZone,
        nbSansGps,
        tauxConformite,
        statutConformite,
        premiereVisite,
        derniereVisite,
        visiteursSummary,
        visites: sortedVisits
      };
    };

    // Parcourir toute la Base Clients
    for (const c of visiteData.clients || []) {
      const code = String(c.code || '').trim();
      if (!code) continue;
      const unpadded = code.replace(/^0+/, '');
      const clientVisits = visitsByCode[code] || (unpadded && unpadded !== code ? visitsByCode[unpadded] : undefined) || [];
      matchedCodes.add(code);
      if (unpadded) matchedCodes.add(unpadded);

      const rawChef = (c.chef || '').trim();
      const cdzMatch = getCdzForSupervisor(rawChef);
      const resolvedChef = cdzMatch ? cdzMatch.cdzName : rawChef || '— Non rattaché —';

      rows.push(
        buildRow(
          code,
          {
            nom: c.nom || `Client ${code}`,
            chef: resolvedChef,
            superviseur: c.superviseur || rawChef || '—',
            cdr: c.cdr || '—',
            repr: c.repr || '—',
            activite: c.activite || '—',
            classe: c.classe || '—',
            statutClient: c.statut || '—',
            ca25: c.ca25 || 0,
            ca26: c.ca26 || 0,
            nbrFrz: c.nbrFrz || 0,
            routing: c.routing || '—',
            dateDernFact: c.dateDernFact || '',
            clientLat: c.lat || 0,
            clientLng: c.lng || 0,
            inBaseClient: true
          },
          clientVisits
        )
      );
    }

    // Ajouter les éventuels clients visités absents de la Base Clients
    for (const [code, clientVisits] of Object.entries(visitsByCode)) {
      if (matchedCodes.has(code)) continue;
      const sample = clientVisits[0];
      rows.push(
        buildRow(
          code,
          {
            nom: sample?.clientNom || `Client ${code} (Hors base)`,
            chef: '— Hors Base Clients —',
            superviseur: '—',
            cdr: '—',
            repr: '—',
            activite: sample?.activite || '—',
            classe: '—',
            statutClient: 'Hors base',
            ca25: 0,
            ca26: 0,
            nbrFrz: 0,
            routing: '—',
            dateDernFact: '',
            clientLat: 0,
            clientLng: 0,
            inBaseClient: false
          },
          clientVisits
        )
      );
    }

    return rows;
  }, [visiteData.clients, filteredRawVisites]);

  // 3. Filtrer le regroupement par critères Client & Conformité
  const filteredRows = useMemo(() => {
    const q = vSearch.trim().toLowerCase();
    const hasVisiteurFilter = vVisiteurs.length > 0;
    const hasDateFilter = Boolean(vDateFrom || vDateTo);

    return allReconciledRows.filter((r) => {
      // Si l'utilisateur filtre explicitement par visiteur ou plage de dates de visite,
      // masquer les clients à 0 visite sur ce filtre pour se concentrer sur les visites concernées
      // (sauf si l'utilisateur a explicitement coché "Non visité" dans Conformité)
      if ((hasVisiteurFilter || hasDateFilter) && !vConformites.includes('Non visité') && r.nbVisites === 0) {
        return false;
      }
      if (vChefs.length > 0 && !vChefs.some((c) => c.trim().toLowerCase() === r.chef.trim().toLowerCase())) return false;
      if (vCdrs.length > 0 && !vCdrs.includes(r.cdr)) return false;
      if (vReps.length > 0 && !vReps.includes(r.repr)) return false;
      if (vStatutsClient.length > 0 && !vStatutsClient.includes(r.statutClient)) return false;
      if (vClasses.length > 0 && !vClasses.includes(r.classe)) return false;
      if (vConformites.length > 0 && !vConformites.includes(r.statutConformite)) return false;

      if (q) {
        const hay = [
          r.code,
          r.nom,
          r.chef,
          r.superviseur,
          r.cdr,
          r.repr,
          r.activite,
          ...r.visiteursSummary.map((v) => `${v.nom} ${v.email}`)
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allReconciledRows, vChefs, vCdrs, vReps, vStatutsClient, vClasses, vConformites, vSearch, vVisiteurs, vDateFrom, vDateTo]);

  // Reset pagination when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filteredRows.length, sortBy, sortDir]);

  // 4. Tri dynamique
  const sortedRows = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return [...filteredRows].sort((a, b) => {
      if (sortBy === 'nbVisites') {
        if (a.nbVisites !== b.nbVisites) return (a.nbVisites - b.nbVisites) * dir;
        return (b.tauxConformite ?? -1) - (a.tauxConformite ?? -1);
      }
      if (sortBy === 'taux') {
        const ta = a.tauxConformite ?? -1;
        const tb = b.tauxConformite ?? -1;
        if (ta !== tb) return (ta - tb) * dir;
        return (b.nbVisites - a.nbVisites);
      }
      if (sortBy === 'ca26') return (a.ca26 - b.ca26) * dir;
      if (sortBy === 'derniereVisite') return (a.derniereVisite || '').localeCompare(b.derniereVisite || '') * dir;
      return a.nom.localeCompare(b.nom, 'fr') * dir;
    });
  }, [filteredRows, sortBy, sortDir]);

  const handleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'nom' ? 'asc' : 'desc');
    }
  };

  // 5. KPIs globaux calculés sur filteredRows
  const metrics = useMemo(() => {
    let totalClients = filteredRows.length;
    let clientsActifs = 0;
    let clientsVisites = 0;
    let clientsNonVisites = 0;
    let clientsConformes = 0;
    let clientsPartiels = 0;
    let clientsNonConformes = 0;
    let totalVisites = 0;
    let totalSurSite = 0;
    let totalHorsZone = 0;
    let totalNonSpec = 0;
    let totalSansGps = 0;

    const visitorAgg: Record<string, { nom: string; email: string; total: number; surSite: number; horsZone: number; clientsSet: Set<string> }> = {};
    const chefAgg: Record<string, { chef: string; clients: number; visitesClients: number; nonVisites: number; conformes: number; partiels: number; nonConformes: number; totalVisites: number; surSite: number; horsZone: number }> = {};

    for (const r of filteredRows) {
      if (r.statutClient.toLowerCase() === 'actif') clientsActifs++;
      if (r.nbVisites > 0) clientsVisites++;
      else clientsNonVisites++;

      if (r.statutConformite === 'Conforme (Sur site)') clientsConformes++;
      else if (r.statutConformite === 'Partiellement conforme') clientsPartiels++;
      else if (r.statutConformite === 'Non conforme (Hors zone)') clientsNonConformes++;

      totalVisites += r.nbVisites;
      totalSurSite += r.nbSurSite;
      totalHorsZone += r.nbHorsZone;
      totalSansGps += r.nbSansGps;
      totalNonSpec += Math.max(0, r.nbVisites - r.nbSurSite - r.nbHorsZone);

      const kChef = r.chef || '— Non rattaché —';
      if (!chefAgg[kChef]) {
        chefAgg[kChef] = {
          chef: kChef,
          clients: 0,
          visitesClients: 0,
          nonVisites: 0,
          conformes: 0,
          partiels: 0,
          nonConformes: 0,
          totalVisites: 0,
          surSite: 0,
          horsZone: 0
        };
      }
      chefAgg[kChef].clients++;
      if (r.nbVisites > 0) chefAgg[kChef].visitesClients++;
      else chefAgg[kChef].nonVisites++;
      if (r.statutConformite === 'Conforme (Sur site)') chefAgg[kChef].conformes++;
      else if (r.statutConformite === 'Partiellement conforme') chefAgg[kChef].partiels++;
      else if (r.statutConformite === 'Non conforme (Hors zone)') chefAgg[kChef].nonConformes++;
      chefAgg[kChef].totalVisites += r.nbVisites;
      chefAgg[kChef].surSite += r.nbSurSite;
      chefAgg[kChef].horsZone += r.nbHorsZone;

      for (const v of r.visites) {
        const vKey = (v.visiteurEmail || '').toLowerCase() || 'inconnu';
        if (!visitorAgg[vKey]) {
          visitorAgg[vKey] = {
            nom: resolveVisitorDisplayName(v.visiteurEmail, v.visiteurNom),
            email: vKey,
            total: 0,
            surSite: 0,
            horsZone: 0,
            clientsSet: new Set()
          };
        }
        visitorAgg[vKey].total++;
        if (v.statutGps === 'Sur site') visitorAgg[vKey].surSite++;
        else if (v.statutGps === 'Hors zone') visitorAgg[vKey].horsZone++;
        visitorAgg[vKey].clientsSet.add(r.code);
      }
    }

    const byVisitor = Object.values(visitorAgg).sort((a, b) => b.total - a.total);
    const byChef = Object.values(chefAgg).sort((a, b) => b.clients - a.clients);

    return {
      totalClients,
      clientsActifs,
      clientsVisites,
      clientsNonVisites,
      clientsConformes,
      clientsPartiels,
      clientsNonConformes,
      totalVisites,
      totalSurSite,
      totalHorsZone,
      totalNonSpec,
      totalSansGps,
      avgVisitesParClient: clientsVisites > 0 ? (totalVisites / clientsVisites).toFixed(1) : '0',
      byVisitor,
      byChef
    };
  }, [filteredRows]);

  // 6. Rendu des graphiques (Nude & Dark Contour aesthetic)
  useEffect(() => {
    if (chartGpsRef.current) {
      if (chartGpsInst.current) chartGpsInst.current.destroy();
      chartGpsInst.current = new ChartJS(chartGpsRef.current, {
        type: 'doughnut',
        data: {
          labels: ['✅ Sur site (Conforme)', '❌ Hors zone', 'Non spécifié'],
          datasets: [
            {
              data: [metrics.totalSurSite, metrics.totalHorsZone, metrics.totalNonSpec],
              backgroundColor: [NUDE_COLORS.ok, NUDE_COLORS.ko, NUDE_COLORS.partial],
              borderColor: NUDE_COLORS.contour,
              borderWidth: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: NUDE_COLORS.espresso, font: { size: 11, weight: 'bold' }, boxWidth: 12, padding: 12 }
            }
          }
        }
      });
    }

    if (chartConfRef.current) {
      if (chartConfInst.current) chartConfInst.current.destroy();
      chartConfInst.current = new ChartJS(chartConfRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Conforme (100% Sur site)', 'Partiellement conforme', 'Non conforme (Hors zone)', 'Non visités (0 visite)'],
          datasets: [
            {
              data: [
                metrics.clientsConformes,
                metrics.clientsPartiels,
                metrics.clientsNonConformes,
                metrics.clientsNonVisites
              ],
              backgroundColor: [NUDE_COLORS.ok, NUDE_COLORS.partial, NUDE_COLORS.ko, '#D9CBBF'],
              borderColor: NUDE_COLORS.contour,
              borderWidth: 2
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: NUDE_COLORS.espresso, font: { size: 11, weight: 'bold' }, boxWidth: 12, padding: 10 }
            }
          }
        }
      });
    }

    if (chartVisitorRef.current) {
      if (chartVisitorInst.current) chartVisitorInst.current.destroy();
      const topVis = metrics.byVisitor.slice(0, 12);
      chartVisitorInst.current = new ChartJS(chartVisitorRef.current, {
        type: 'bar',
        data: {
          labels: topVis.map((v) => v.nom),
          datasets: [
            {
              label: 'Sur site',
              data: topVis.map((v) => v.surSite),
              backgroundColor: NUDE_COLORS.ok,
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.5,
              borderRadius: 4
            },
            {
              label: 'Hors zone',
              data: topVis.map((v) => v.horsZone),
              backgroundColor: NUDE_COLORS.ko,
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.5,
              borderRadius: 4
            }
          ]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { stacked: true, grid: { color: 'rgba(43,33,27,0.08)' }, ticks: { color: NUDE_COLORS.espresso, font: { size: 10 } } },
            y: { stacked: true, grid: { display: false }, ticks: { color: NUDE_COLORS.espresso, font: { size: 10, weight: 'bold' } } }
          },
          plugins: {
            legend: { position: 'bottom', labels: { color: NUDE_COLORS.espresso, font: { size: 11, weight: 'bold' }, boxWidth: 12 } }
          }
        }
      });
    }

    if (chartChefRef.current) {
      if (chartChefInst.current) chartChefInst.current.destroy();
      const topChefs = metrics.byChef.slice(0, 10);
      chartChefInst.current = new ChartJS(chartChefRef.current, {
        type: 'bar',
        data: {
          labels: topChefs.map((c) => c.chef),
          datasets: [
            {
              label: 'Conformes',
              data: topChefs.map((c) => c.conformes),
              backgroundColor: NUDE_COLORS.ok,
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.2
            },
            {
              label: 'Partiels',
              data: topChefs.map((c) => c.partiels),
              backgroundColor: NUDE_COLORS.partial,
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.2
            },
            {
              label: 'Non conformes',
              data: topChefs.map((c) => c.nonConformes),
              backgroundColor: NUDE_COLORS.ko,
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.2
            },
            {
              label: 'Non visités',
              data: topChefs.map((c) => c.nonVisites),
              backgroundColor: '#D9CBBF',
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.2
            }
          ]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { stacked: true, grid: { color: 'rgba(43,33,27,0.08)' }, ticks: { color: NUDE_COLORS.espresso, font: { size: 10 } } },
            y: { stacked: true, grid: { display: false }, ticks: { color: NUDE_COLORS.espresso, font: { size: 10, weight: 'bold' } } }
          },
          plugins: {
            legend: { position: 'bottom', labels: { color: NUDE_COLORS.espresso, font: { size: 11, weight: 'bold' }, boxWidth: 10 } }
          }
        }
      });
    }

    return () => {
      if (chartGpsInst.current) chartGpsInst.current.destroy();
      if (chartConfInst.current) chartConfInst.current.destroy();
      if (chartVisitorInst.current) chartVisitorInst.current.destroy();
      if (chartChefInst.current) chartChefInst.current.destroy();
    };
  }, [metrics]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedRows = sortedRows.slice(startIdx, startIdx + pageSize);

  const conformiteBadge = (status: VisiteClientRow['statutConformite']) => {
    if (status === 'Conforme (Sur site)') {
      return 'bg-[#DCE8DB] text-[#1D4224] border-[#2B211B]';
    }
    if (status === 'Partiellement conforme') {
      return 'bg-[#F5E6CA] text-[#593B0B] border-[#2B211B]';
    }
    if (status === 'Non conforme (Hors zone)') {
      return 'bg-[#F1D4CE] text-[#6B1D1A] border-[#2B211B]';
    }
    return 'bg-[#EAE1D8] text-[#4A3E36] border-[#2B211B]';
  };

  return (
    <div className="rounded-3xl bg-[#F6EFE8] border-2 border-[#2B211B] p-4 sm:p-5 shadow-[4px_4px_0px_#2B211B] space-y-5 text-[#231B16]">
      {/* Confidential Top Banner — Nude & Espresso Contour */}
      <div className="rounded-2xl bg-[#FDF9F5] border-2 border-[#2B211B] p-4 shadow-[3px_3px_0px_#2B211B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold bg-[#2B211B] text-[#F6EFE8] tracking-wide">
              <Lock className="w-3.5 h-3.5 text-[#E8C5B0]" />
              ACCÈS STRICTEMENT CONFIDENTIEL
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EFE2D3] text-[#2B211B] border border-[#2B211B]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#4F775C]" />
              Sofiene Gafsi · Oubaiedallah · Yosra Dallegi
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-extrabold text-[#231B16] tracking-tight pt-1">
            Rapprochement Base Clients &amp; Conformité des Visites Terrain
          </h2>
          <p className="text-xs text-[#6E5A4F]">
            Regroupement par client ({fmt(visiteData.clients?.length || 0)} clients Base ↔ {fmt(visiteData.visites?.length || 0)} visites Google Sheet) · Dernière sync : <span className="font-bold text-[#231B16]">{visiteData.maj || 'En attente'}</span>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#EFE2D3] hover:bg-[#E5D3BF] text-[#231B16] border-2 border-[#2B211B] shadow-[2px_2px_0px_#2B211B] active:translate-y-0.5 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Synchronisation...' : 'Synchroniser Google Sheet'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportVisitesReconciliationExcel(sortedRows)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#2B211B] hover:bg-[#3F3129] text-[#FDF9F5] border-2 border-[#2B211B] shadow-[2px_2px_0px_#8D7362] active:translate-y-0.5 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#E8C5B0]" />
            <span>Exporter Rapprochement Excel</span>
          </button>
        </div>
      </div>

      {/* 6 KPI Cards — Nude shades + Dark Contours */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="rounded-2xl bg-[#F5EBE1] border-2 border-[#2B211B] p-3.5 shadow-[3px_3px_0px_#2B211B]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E5A4F]">Clients Base</div>
          <div className="text-2xl font-black text-[#231B16] mt-1">{fmt(metrics.totalClients)}</div>
          <div className="text-[11px] font-semibold text-[#5C4B42] mt-1">
            {fmt(metrics.clientsActifs)} actifs · {fmt(metrics.totalClients - metrics.clientsActifs)} non actifs
          </div>
        </div>

        <div className="rounded-2xl bg-[#E7EDE4] border-2 border-[#2B211B] p-3.5 shadow-[3px_3px_0px_#2B211B]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#314A38]">Clients Visités</div>
          <div className="text-2xl font-black text-[#1D4224] mt-1">{fmt(metrics.clientsVisites)}</div>
          <div className="text-[11px] font-bold text-[#314A38] mt-1">
            {pct(metrics.clientsVisites, metrics.totalClients)}% couverture base
          </div>
        </div>

        <div className="rounded-2xl bg-[#F4E2DC] border-2 border-[#2B211B] p-3.5 shadow-[3px_3px_0px_#2B211B]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B2D28]">Clients Non Visités</div>
          <div className="text-2xl font-black text-[#6B1D1A] mt-1">{fmt(metrics.clientsNonVisites)}</div>
          <div className="text-[11px] font-bold text-[#6B2D28] mt-1">
            {pct(metrics.clientsNonVisites, metrics.totalClients)}% sans visite
          </div>
        </div>

        <div className="rounded-2xl bg-[#EFE2D3] border-2 border-[#2B211B] p-3.5 shadow-[3px_3px_0px_#2B211B]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#6E5A4F]">Total Visites</div>
          <div className="text-2xl font-black text-[#231B16] mt-1">{fmt(metrics.totalVisites)}</div>
          <div className="text-[11px] font-semibold text-[#5C4B42] mt-1">
            Moy. {metrics.avgVisitesParClient} visite(s) / client
          </div>
        </div>

        <div className="rounded-2xl bg-[#DCE8DB] border-2 border-[#2B211B] p-3.5 shadow-[3px_3px_0px_#2B211B]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#1D4224]">Visites Sur Site</div>
          <div className="text-2xl font-black text-[#1D4224] mt-1">{fmt(metrics.totalSurSite)}</div>
          <div className="text-[11px] font-extrabold text-[#1D4224] mt-1">
            {pct(metrics.totalSurSite, metrics.totalVisites)}% Conformité GPS
          </div>
        </div>

        <div className="rounded-2xl bg-[#F1D4CE] border-2 border-[#2B211B] p-3.5 shadow-[3px_3px_0px_#2B211B]">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B1D1A]">Visites Hors Zone</div>
          <div className="text-2xl font-black text-[#6B1D1A] mt-1">{fmt(metrics.totalHorsZone)}</div>
          <div className="text-[11px] font-bold text-[#6B2D28] mt-1">
            dont {fmt(metrics.totalSansGps)} sans GPS (0,0)
          </div>
        </div>
      </div>

      {/* Quick Filter Pills by Compliance Status */}
      {onQuickFilterConformite && (
        <div className="flex items-center gap-2 flex-wrap bg-[#FDF9F5] border-2 border-[#2B211B] rounded-2xl p-3">
          <span className="text-xs font-extrabold text-[#231B16] mr-1">Accès rapide conformité :</span>
          {[
            { label: `Tous (${fmt(allReconciledRows.length)})`, val: [] as string[], style: 'bg-[#EFE2D3]' },
            { label: `✅ Conforme (${fmt(metrics.clientsConformes)})`, val: ['Conforme (Sur site)'], style: 'bg-[#DCE8DB] text-[#1D4224]' },
            { label: `⚠️ Partiel (${fmt(metrics.clientsPartiels)})`, val: ['Partiellement conforme'], style: 'bg-[#F5E6CA] text-[#593B0B]' },
            { label: `❌ Hors zone (${fmt(metrics.clientsNonConformes)})`, val: ['Non conforme (Hors zone)'], style: 'bg-[#F1D4CE] text-[#6B1D1A]' },
            { label: `⭕ Non visités (${fmt(metrics.clientsNonVisites)})`, val: ['Non visité'], style: 'bg-[#EAE1D8] text-[#4A3E36]' }
          ].map((btn) => {
            const active =
              btn.val.length === 0
                ? vConformites.length === 0
                : vConformites.length === 1 && vConformites[0] === btn.val[0];
            return (
              <button
                key={btn.label}
                type="button"
                onClick={() => onQuickFilterConformite(btn.val)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border-[1.5px] border-[#2B211B] transition cursor-pointer ${
                  active
                    ? 'bg-[#2B211B] text-[#FDF9F5] shadow-[2px_2px_0px_#8D7362]'
                    : `${btn.style} hover:opacity-90`
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#FDF9F5] border-2 border-[#2B211B] p-4 shadow-[3px_3px_0px_#2B211B]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Conformité GPS des Visites</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFE2D3] border border-[#2B211B]">
              {fmt(metrics.totalVisites)} visites
            </span>
          </div>
          <div className="h-[240px]">
            <canvas ref={chartGpsRef} />
          </div>
        </div>

        <div className="rounded-2xl bg-[#FDF9F5] border-2 border-[#2B211B] p-4 shadow-[3px_3px_0px_#2B211B]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Rapprochement Couverture Base Clients</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFE2D3] border border-[#2B211B]">
              {fmt(metrics.totalClients)} clients
            </span>
          </div>
          <div className="h-[240px]">
            <canvas ref={chartConfRef} />
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#FDF9F5] border-2 border-[#2B211B] p-4 shadow-[3px_3px_0px_#2B211B]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Top Visiteurs — Sur site vs Hors zone</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFE2D3] border border-[#2B211B]">
              {metrics.byVisitor.length} visiteurs
            </span>
          </div>
          <div className="h-[300px]">
            <canvas ref={chartVisitorRef} />
          </div>
        </div>

        <div className="rounded-2xl bg-[#FDF9F5] border-2 border-[#2B211B] p-4 shadow-[3px_3px_0px_#2B211B]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Couverture Clients par Zone / Responsable</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#EFE2D3] border border-[#2B211B]">
              {metrics.byChef.length} zones
            </span>
          </div>
          <div className="h-[300px]">
            <canvas ref={chartChefRef} />
          </div>
        </div>
      </div>

      {/* Synthèse Rapprochement par Zone */}
      <div className="rounded-2xl bg-[#FDF9F5] border-2 border-[#2B211B] p-4 shadow-[3px_3px_0px_#2B211B]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-extrabold text-[#231B16]">Synthèse Conformité &amp; Couverture par Zone</h3>
          <button
            type="button"
            onClick={() => setShowZoneSummary((s) => !s)}
            className="text-xs font-bold px-3 py-1 rounded-lg bg-[#EFE2D3] border border-[#2B211B] cursor-pointer hover:bg-[#E5D3BF]"
          >
            {showZoneSummary ? 'Réduire' : 'Afficher'}
          </button>
        </div>
        {showZoneSummary && (
          <div className="overflow-x-auto max-h-[280px] rounded-xl border-[1.5px] border-[#2B211B]">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#2B211B] text-[#FDF9F5] sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 font-bold">Chef de Zone</th>
                  <th className="py-2.5 px-3 text-right font-bold">Clients Base</th>
                  <th className="py-2.5 px-3 text-right font-bold">Visités</th>
                  <th className="py-2.5 px-3 text-right font-bold">Non visités</th>
                  <th className="py-2.5 px-3 text-right font-bold">Couverture</th>
                  <th className="py-2.5 px-3 text-right font-bold">Total Visites</th>
                  <th className="py-2.5 px-3 text-right font-bold">Sur site ✅</th>
                  <th className="py-2.5 px-3 text-right font-bold">Hors zone ❌</th>
                  <th className="py-2.5 px-3 text-right font-bold">Conformité GPS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2B211B]/20 bg-[#FDF9F5]">
                {metrics.byChef.map((c) => {
                  const cov = pct(c.visitesClients, c.clients);
                  const conf = pct(c.surSite, c.totalVisites);
                  return (
                    <tr key={c.chef} className="hover:bg-[#F3E8DE] transition">
                      <td className="py-2 px-3 font-bold text-[#231B16]">{c.chef}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{fmt(c.clients)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[#1D4224]">{fmt(c.visitesClients)}</td>
                      <td className="py-2 px-3 text-right font-mono text-[#6B1D1A]">{fmt(c.nonVisites)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{cov}%</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{fmt(c.totalVisites)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[#1D4224]">{fmt(c.surSite)}</td>
                      <td className="py-2 px-3 text-right font-mono text-[#6B1D1A]">{fmt(c.horsZone)}</td>
                      <td className="py-2 px-3 text-right">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border border-[#2B211B] ${
                          conf >= 50 ? 'bg-[#DCE8DB] text-[#1D4224]' : conf > 0 ? 'bg-[#F5E6CA] text-[#593B0B]' : 'bg-[#F1D4CE] text-[#6B1D1A]'
                        }`}>
                          {c.totalVisites > 0 ? `${conf}%` : '—'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Tableau Principal : Regroupement par Client */}
      <div className="rounded-2xl bg-[#FDF9F5] border-2 border-[#2B211B] p-4 shadow-[3px_3px_0px_#2B211B]">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-extrabold text-[#231B16]">
              Regroupement par Client (Rapprochement Base Client ↔ Visite)
            </h3>
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-[#2B211B] text-[#FDF9F5]">
              {fmt(sortedRows.length)} client{sortedRows.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[#6E5A4F]">Trier par :</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-[#EFE2D3] border-[1.5px] border-[#2B211B] rounded-lg px-2 py-1 font-bold text-[#231B16] focus:outline-none cursor-pointer"
            >
              <option value="nbVisites">Nombre de visites</option>
              <option value="taux">Taux conformité GPS</option>
              <option value="derniereVisite">Dernière visite</option>
              <option value="ca26">CA 2026</option>
              <option value="nom">Nom client</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              className="px-2.5 py-1 rounded-lg bg-[#EFE2D3] border-[1.5px] border-[#2B211B] font-bold cursor-pointer hover:bg-[#E5D3BF]"
              title="Inverser l'ordre de tri"
            >
              {sortDir === 'desc' ? '↓ Décroissant' : '↑ Croissant'}
            </button>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-[#EFE2D3] border-[1.5px] border-[#2B211B] rounded-lg px-2 py-1 font-bold text-[#231B16] focus:outline-none cursor-pointer"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={200}>200 / page</option>
            </select>
          </div>
        </div>

        {/* Table Desktop + Responsive Horizontal Scroll */}
        <div className="overflow-x-auto rounded-xl border-2 border-[#2B211B]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-[#2B211B] text-[#FDF9F5]">
              <tr>
                <th onClick={() => handleSort('nom')} className="py-3 px-3 font-bold cursor-pointer hover:text-[#E8C5B0] whitespace-nowrap">
                  Client (Base Clients) {sortBy === 'nom' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th className="py-3 px-3 font-bold whitespace-nowrap">Zone · Représentant</th>
                <th onClick={() => handleSort('nbVisites')} className="py-3 px-3 text-center font-bold cursor-pointer hover:text-[#E8C5B0] whitespace-nowrap">
                  Nb Visites {sortBy === 'nbVisites' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th onClick={() => handleSort('taux')} className="py-3 px-3 font-bold cursor-pointer hover:text-[#E8C5B0] whitespace-nowrap">
                  Conformité GPS {sortBy === 'taux' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th className="py-3 px-3 font-bold whitespace-nowrap">Statut Conformité</th>
                <th onClick={() => handleSort('derniereVisite')} className="py-3 px-3 font-bold cursor-pointer hover:text-[#E8C5B0] whitespace-nowrap">
                  Dernière visite &amp; Visiteur(s) {sortBy === 'derniereVisite' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th onClick={() => handleSort('ca26')} className="py-3 px-3 text-right font-bold cursor-pointer hover:text-[#E8C5B0] whitespace-nowrap">
                  CA 2026 / Frigos {sortBy === 'ca26' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                </th>
                <th className="py-3 px-3 text-center font-bold">Détail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2B211B]/20 bg-[#FDF9F5]">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#6E5A4F] font-semibold">
                    {isLoading
                      ? 'Chargement et rapprochement de la Base Clients et des Visites...'
                      : 'Aucun client ne correspond aux filtres sélectionnés.'}
                  </td>
                </tr>
              ) : (
                paginatedRows.map((r) => (
                  <tr
                    key={r.code}
                    onClick={() => setSelectedClient(r)}
                    className="hover:bg-[#F3E8DE] transition cursor-pointer"
                  >
                    <td className="py-2.5 px-3 max-w-[260px]">
                      <div className="font-extrabold text-[#231B16] truncate" title={r.nom}>
                        {r.nom}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#EFE2D3] border border-[#2B211B]">
                          #{r.code}
                        </span>
                        <span className={`text-[10px] font-bold px-1.5 rounded border border-[#2B211B] ${
                          r.statutClient.toLowerCase() === 'actif' ? 'bg-[#DCE8DB] text-[#1D4224]' : 'bg-[#EAE1D8] text-[#4A3E36]'
                        }`}>
                          {r.statutClient}
                        </span>
                        {r.classe && r.classe !== '—' && (
                          <span className="text-[10px] font-bold text-[#6E5A4F]">Cl. {r.classe}</span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 max-w-[200px]">
                      <div className="font-bold text-[#231B16] truncate">{r.chef}</div>
                      <div className="text-[11px] text-[#6E5A4F] truncate">
                        {r.cdr !== '—' ? `${r.cdr} · ` : ''}{r.repr}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-flex items-center justify-center min-w-[36px] px-2.5 py-1 rounded-xl font-mono text-xs font-black border-[1.5px] border-[#2B211B] ${
                          r.nbVisites > 0 ? 'bg-[#EFE2D3] text-[#231B16]' : 'bg-[#EAE1D8] text-[#6E5A4F]'
                        }`}
                      >
                        {r.nbVisites}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 min-w-[165px]">
                      {r.nbVisites === 0 ? (
                        <span className="text-[11px] text-[#6E5A4F] italic">Aucune visite</span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span className="text-[#1D4224]">✅ {r.nbSurSite}</span>
                            <span className="text-[#6B1D1A]">❌ {r.nbHorsZone}</span>
                            <span className="font-mono text-[#231B16]">{r.tauxConformite}%</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-[#EAE1D8] border border-[#2B211B] overflow-hidden flex">
                            <div
                              style={{ width: `${r.tauxConformite || 0}%` }}
                              className="bg-[#4F775C] h-full"
                            />
                            <div
                              style={{ width: `${pct(r.nbHorsZone, r.nbVisites)}%` }}
                              className="bg-[#B55349] h-full"
                            />
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-extrabold border-[1.5px] ${conformiteBadge(r.statutConformite)}`}>
                        {r.statutConformite}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 max-w-[230px]">
                      {r.nbVisites === 0 ? (
                        <span className="text-[11px] text-[#6E5A4F]">—</span>
                      ) : (
                        <div>
                          <div className="font-bold text-[#231B16] flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-[#6E5A4F]" />
                            <span>{frDate(r.derniereVisite)}</span>
                          </div>
                          <div className="text-[11px] text-[#5C4B42] truncate" title={r.visiteursSummary.map((v) => `${v.nom} (${v.total})`).join(', ')}>
                            {r.visiteursSummary.map((v) => `${v.nom} (${v.total})`).join(', ')}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="font-mono font-bold text-[#231B16]">{fmt(r.ca26)} TND</div>
                      <div className="text-[10px] text-[#6E5A4F]">{r.nbrFrz} frigo{r.nbrFrz > 1 ? 's' : ''}</div>
                    </td>

                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedClient(r);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#EFE2D3] hover:bg-[#2B211B] hover:text-[#FDF9F5] border-[1.5px] border-[#2B211B] transition cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Voir</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="font-bold text-[#5C4B42]">
              Affichage {fmt(startIdx + 1)}–{fmt(Math.min(startIdx + pageSize, sortedRows.length))} sur {fmt(sortedRows.length)} clients
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage(1)}
                className="p-1.5 rounded-lg bg-[#EFE2D3] border border-[#2B211B] disabled:opacity-40 cursor-pointer"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg bg-[#EFE2D3] border border-[#2B211B] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1 rounded-lg bg-[#2B211B] text-[#FDF9F5] font-bold">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg bg-[#EFE2D3] border border-[#2B211B] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="p-1.5 rounded-lg bg-[#EFE2D3] border border-[#2B211B] disabled:opacity-40 cursor-pointer"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Détail Client & Historique Visites */}
      {selectedClient && (
        <div
          className="fixed inset-0 z-50 bg-[#1B1410]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => setSelectedClient(null)}
        >
          <div
            className="bg-[#FAF4ED] border-2 border-[#2B211B] rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-[6px_6px_0px_#2B211B]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="px-5 py-4 bg-[#2B211B] text-[#FDF9F5] flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#EFE2D3] text-[#231B16]">
                    Code #{selectedClient.code}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#4F775C] text-white">
                    {selectedClient.statutClient}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border border-[#FDF9F5]/40 ${conformiteBadge(selectedClient.statutConformite)}`}>
                    {selectedClient.statutConformite}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold mt-1.5">{selectedClient.nom}</h3>
                <p className="text-xs text-[#E5D3BF] mt-0.5">
                  Zone : {selectedClient.chef} · Délégation : {selectedClient.cdr} · Représentant : {selectedClient.repr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="p-1.5 rounded-xl bg-[#FDF9F5]/15 hover:bg-[#FDF9F5]/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Fiche synthèse client */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#FDF9F5] border-[1.5px] border-[#2B211B] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">Total Visites</div>
                  <div className="text-xl font-black text-[#231B16] mt-0.5">{selectedClient.nbVisites}</div>
                  <div className="text-[11px] text-[#5C4B42]">
                    {selectedClient.nbSurSite} ✅ / {selectedClient.nbHorsZone} ❌
                  </div>
                </div>
                <div className="rounded-xl bg-[#FDF9F5] border-[1.5px] border-[#2B211B] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">Conformité GPS</div>
                  <div className="text-xl font-black text-[#231B16] mt-0.5">
                    {selectedClient.tauxConformite != null ? `${selectedClient.tauxConformite}%` : '—'}
                  </div>
                  <div className="text-[11px] text-[#5C4B42]">
                    {selectedClient.nbSansGps} sans coord. (0,0)
                  </div>
                </div>
                <div className="rounded-xl bg-[#FDF9F5] border-[1.5px] border-[#2B211B] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">CA 2026 / 2025</div>
                  <div className="text-base font-black text-[#231B16] mt-0.5">{fmt(selectedClient.ca26)} TND</div>
                  <div className="text-[11px] text-[#5C4B42]">2025 : {fmt(selectedClient.ca25)} TND</div>
                </div>
                <div className="rounded-xl bg-[#FDF9F5] border-[1.5px] border-[#2B211B] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">GPS Client Officiel</div>
                  {selectedClient.clientLat && selectedClient.clientLng ? (
                    <a
                      href={`https://www.google.com/maps?q=${selectedClient.clientLat},${selectedClient.clientLng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 mt-1 font-bold text-[#1D4224] underline"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Voir sur Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <div className="text-[11px] text-[#6B1D1A] font-bold mt-1">GPS Base manquant</div>
                  )}
                  <div className="text-[10px] text-[#6E5A4F] mt-0.5">
                    Routing: {selectedClient.routing} · {selectedClient.nbrFrz} frigo(s)
                  </div>
                </div>
              </div>

              {/* Visiteurs distincts */}
              {selectedClient.visiteursSummary.length > 0 && (
                <div className="rounded-xl bg-[#EFE2D3] border-[1.5px] border-[#2B211B] p-3">
                  <div className="font-extrabold text-[#231B16] mb-2">Répartition par Visiteur</div>
                  <div className="flex flex-wrap gap-2">
                    {selectedClient.visiteursSummary.map((vs) => (
                      <div
                        key={vs.email}
                        className="px-3 py-1.5 rounded-xl bg-[#FDF9F5] border border-[#2B211B] flex items-center gap-2"
                      >
                        <span className="font-bold text-[#231B16]">{vs.nom}</span>
                        <span className="font-mono font-black px-1.5 rounded bg-[#EFE2D3] border border-[#2B211B]">
                          {vs.total}
                        </span>
                        <span className="text-[#1D4224] font-bold">✅ {vs.surSite}</span>
                        <span className="text-[#6B1D1A] font-bold">❌ {vs.horsZone}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Détail chronologique des visites */}
              <div>
                <h4 className="font-extrabold text-[#231B16] text-sm mb-2">
                  Historique détaillé des visites ({selectedClient.visites.length})
                </h4>
                {selectedClient.visites.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-[#FDF9F5] border-[1.5px] border-[#2B211B] text-[#6E5A4F] font-semibold">
                    Ce client n&apos;a aucune visite enregistrée dans le fichier Visite Client sur la période sélectionnée.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border-[1.5px] border-[#2B211B]">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-[#2B211B] text-[#FDF9F5]">
                        <tr>
                          <th className="py-2.5 px-3 font-bold">Date</th>
                          <th className="py-2.5 px-3 font-bold">ID Visite</th>
                          <th className="py-2.5 px-3 font-bold">Visiteur</th>
                          <th className="py-2.5 px-3 font-bold">Statut GPS</th>
                          <th className="py-2.5 px-3 font-bold">Position Pointage</th>
                          <th className="py-2.5 px-3 text-right font-bold">Écart vs Client</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2B211B]/20 bg-[#FDF9F5]">
                        {selectedClient.visites.map((v) => {
                          const dist =
                            v.hasCoords && v.lat != null && v.lng != null && selectedClient.clientLat && selectedClient.clientLng
                              ? haversineMeters(selectedClient.clientLat, selectedClient.clientLng, v.lat, v.lng)
                              : null;
                          return (
                            <tr key={v.id} className="hover:bg-[#F3E8DE]">
                              <td className="py-2 px-3 font-bold text-[#231B16] whitespace-nowrap">{frDate(v.date)}</td>
                              <td className="py-2 px-3 font-mono text-[11px] text-[#5C4B42]">{v.id}</td>
                              <td className="py-2 px-3">
                                <div className="font-bold text-[#231B16]">{resolveVisitorDisplayName(v.visiteurEmail, v.visiteurNom)}</div>
                                <div className="text-[10px] text-[#6E5A4F]">{v.visiteurEmail || '—'}</div>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border border-[#2B211B] ${
                                    v.statutGps === 'Sur site'
                                      ? 'bg-[#DCE8DB] text-[#1D4224]'
                                      : v.statutGps === 'Hors zone'
                                      ? 'bg-[#F1D4CE] text-[#6B1D1A]'
                                      : 'bg-[#EAE1D8] text-[#4A3E36]'
                                  }`}
                                >
                                  {v.statutGps === 'Sur site' ? '✅ Sur site' : v.statutGps === 'Hors zone' ? '❌ Hors zone' : 'Non spécifié'}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px]">
                                {v.hasCoords && v.lat != null && v.lng != null ? (
                                  <a
                                    href={`https://www.google.com/maps?q=${v.lat},${v.lng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-[#1D4224] font-bold underline"
                                  >
                                    <span>{v.positionRaw}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                ) : (
                                  <span className="text-[#6B1D1A]">{v.positionRaw || '—'}</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-[#231B16] whitespace-nowrap">
                                {formatDistance(dist)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
