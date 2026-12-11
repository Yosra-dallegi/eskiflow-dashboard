import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Chart as ChartJS,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
} from 'chart.js';
import L from 'leaflet';
import {
  Lock,
  MapPin,
  Eye,
  Calendar,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Download,
  RefreshCw,
  X,
  ExternalLink,
  LayoutGrid,
  Table,
  Users,
  Check,
  AlertTriangle,
  TrendingUp,
  Loader2
} from 'lucide-react';
import { VisiteData, VisiteClientRow, VisiteItem } from '../types/task';
import { getCdzForSupervisor, EMAIL_TO_NAME } from '../data/cdzHierarchy';
import { exportVisitesReconciliationExcel } from '../services/exportService';
import { escapeHtml, fmt, pct, frDate } from '../utils/helpers';

ChartJS.register(
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

interface VisitesTabProps {
  visiteData: VisiteData;
  isLoading: boolean;
  error?: string | null;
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

const PALETTE = {
  border: '#E2E8F0',
  text: '#0F172A',
  muted: '#64748B',
  ok: '#10B981',      // Emerald 500
  partial: '#F59E0B', // Amber 500
  ko: '#EF4444',      // Rose/Red 500
  unvisited: '#94A3B8', // Slate 400
  blue: '#3B82F6'
};

const CHART_FONT_FAMILY = "'Inter', system-ui, sans-serif";
const MAX_VISITE_CLIENT_MARKERS = 1800;
const MAX_VISITE_POINT_MARKERS = 1500;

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
  error = null,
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
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedClient) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedClient(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedClient]);
  const [sortBy, setSortBy] = useState<'nbVisites' | 'taux' | 'ca26' | 'derniereVisite' | 'nom'>('nbVisites');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [showZoneSummary, setShowZoneSummary] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );
  const [mapLayerMode, setMapLayerMode] = useState<'clients' | 'visites' | 'both'>('clients');

  // Charts refs
  const chartGpsRef = useRef<HTMLCanvasElement | null>(null);
  const chartConfRef = useRef<HTMLCanvasElement | null>(null);
  const chartVisitorRef = useRef<HTMLCanvasElement | null>(null);
  const chartChefRef = useRef<HTMLCanvasElement | null>(null);

  const chartGpsInst = useRef<ChartJS | null>(null);
  const chartConfInst = useRef<ChartJS | null>(null);
  const chartVisitorInst = useRef<ChartJS | null>(null);
  const chartChefInst = useRef<ChartJS | null>(null);

  // Map refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const layerGroup = useRef<L.LayerGroup | null>(null);

  // 1. Filtrer les visites par Période (Du/Au) et Visiteur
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

  // 3. Filtrage
  const filteredRows = useMemo(() => {
    const q = vSearch.trim().toLowerCase();
    const hasVisiteurFilter = vVisiteurs.length > 0;
    const hasDateFilter = Boolean(vDateFrom || vDateTo);

    return allReconciledRows.filter((r) => {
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
        return b.nbVisites - a.nbVisites;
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

  // 5. KPIs globaux
  const metrics = useMemo(() => {
    const totalClients = filteredRows.length;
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
    let clientsLocalises = 0;

    const visitorAgg: Record<string, { nom: string; email: string; total: number; surSite: number; horsZone: number; clientsSet: Set<string> }> = {};
    const chefAgg: Record<string, { chef: string; clients: number; visitesClients: number; nonVisites: number; conformes: number; partiels: number; nonConformes: number; totalVisites: number; surSite: number; horsZone: number }> = {};

    for (const r of filteredRows) {
      if (r.statutClient.toLowerCase() === 'actif') clientsActifs++;
      if (r.nbVisites > 0) clientsVisites++;
      else clientsNonVisites++;
      if (r.clientLat && r.clientLng) clientsLocalises++;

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
      clientsLocalises,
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

  // 6. Rendu des Graphiques (Palette Fintech / SaaS épurée — mise à jour incrémentale)
  useEffect(() => {
    const gpsData = [metrics.totalSurSite, metrics.totalHorsZone, metrics.totalNonSpec];
    if (chartGpsRef.current) {
      if (chartGpsInst.current && chartGpsInst.current.canvas === chartGpsRef.current) {
        chartGpsInst.current.data.datasets[0].data = gpsData;
        chartGpsInst.current.update('none');
      } else {
        chartGpsInst.current?.destroy();
        chartGpsInst.current = new ChartJS(chartGpsRef.current, {
          type: 'doughnut',
          data: {
            labels: ['Sur site (Conforme)', 'Hors zone', 'Non spécifié'],
            datasets: [
              {
                data: gpsData,
                backgroundColor: [PALETTE.ok, PALETTE.ko, PALETTE.partial],
                borderColor: '#ffffff',
                borderWidth: 2
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '70%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  color: PALETTE.text,
                  font: { family: CHART_FONT_FAMILY, size: 11, weight: 'bold' },
                  boxWidth: 10,
                  padding: 14,
                  usePointStyle: true
                }
              }
            }
          }
        });
      }
    }

    const confData = [
      metrics.clientsConformes,
      metrics.clientsPartiels,
      metrics.clientsNonConformes,
      metrics.clientsNonVisites
    ];
    if (chartConfRef.current) {
      if (chartConfInst.current && chartConfInst.current.canvas === chartConfRef.current) {
        chartConfInst.current.data.datasets[0].data = confData;
        chartConfInst.current.update('none');
      } else {
        chartConfInst.current?.destroy();
        chartConfInst.current = new ChartJS(chartConfRef.current, {
          type: 'doughnut',
          data: {
            labels: ['Conforme 100%', 'Partiel', 'Hors zone', 'Non visités'],
            datasets: [
              {
                data: confData,
                backgroundColor: [PALETTE.ok, PALETTE.partial, PALETTE.ko, '#CBD5E1'],
                borderColor: '#ffffff',
                borderWidth: 2
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '70%',
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  color: PALETTE.text,
                  font: { family: CHART_FONT_FAMILY, size: 11, weight: 'bold' },
                  boxWidth: 10,
                  padding: 12,
                  usePointStyle: true
                }
              }
            }
          }
        });
      }
    }

    const topVis = metrics.byVisitor.slice(0, 12);
    const visLabels = topVis.map((v) => v.nom);
    const visDatasets = [
      {
        label: 'Sur site',
        data: topVis.map((v) => v.surSite),
        backgroundColor: PALETTE.ok,
        borderRadius: 4
      },
      {
        label: 'Hors zone',
        data: topVis.map((v) => v.horsZone),
        backgroundColor: PALETTE.ko,
        borderRadius: 4
      }
    ];
    if (chartVisitorRef.current) {
      if (chartVisitorInst.current && chartVisitorInst.current.canvas === chartVisitorRef.current) {
        chartVisitorInst.current.data.labels = visLabels;
        chartVisitorInst.current.data.datasets = visDatasets;
        chartVisitorInst.current.update('none');
      } else {
        chartVisitorInst.current?.destroy();
        chartVisitorInst.current = new ChartJS(chartVisitorRef.current, {
          type: 'bar',
          data: { labels: visLabels, datasets: visDatasets },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: {
                stacked: true,
                grid: { color: '#F1F5F9' },
                ticks: { color: PALETTE.muted, font: { family: CHART_FONT_FAMILY, size: 10 } }
              },
              y: {
                stacked: true,
                grid: { display: false },
                ticks: { color: PALETTE.text, font: { family: CHART_FONT_FAMILY, size: 11, weight: 'bold' } }
              }
            },
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  color: PALETTE.text,
                  font: { family: CHART_FONT_FAMILY, size: 11, weight: 'bold' },
                  boxWidth: 10,
                  usePointStyle: true
                }
              }
            }
          }
        });
      }
    }

    const topChefs = metrics.byChef.slice(0, 10);
    const chefLabels = topChefs.map((c) => c.chef);
    const chefDatasets = [
      { label: 'Conformes', data: topChefs.map((c) => c.conformes), backgroundColor: PALETTE.ok, borderRadius: 3 },
      { label: 'Partiels', data: topChefs.map((c) => c.partiels), backgroundColor: PALETTE.partial, borderRadius: 3 },
      { label: 'Non conformes', data: topChefs.map((c) => c.nonConformes), backgroundColor: PALETTE.ko, borderRadius: 3 },
      { label: 'Non visités', data: topChefs.map((c) => c.nonVisites), backgroundColor: '#CBD5E1', borderRadius: 3 }
    ];
    if (chartChefRef.current) {
      if (chartChefInst.current && chartChefInst.current.canvas === chartChefRef.current) {
        chartChefInst.current.data.labels = chefLabels;
        chartChefInst.current.data.datasets = chefDatasets;
        chartChefInst.current.update('none');
      } else {
        chartChefInst.current?.destroy();
        chartChefInst.current = new ChartJS(chartChefRef.current, {
          type: 'bar',
          data: { labels: chefLabels, datasets: chefDatasets },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            scales: {
              x: {
                stacked: true,
                grid: { color: '#F1F5F9' },
                ticks: { color: PALETTE.muted, font: { family: CHART_FONT_FAMILY, size: 10 } }
              },
              y: {
                stacked: true,
                grid: { display: false },
                ticks: { color: PALETTE.text, font: { family: CHART_FONT_FAMILY, size: 11, weight: 'bold' } }
              }
            },
            plugins: {
              legend: {
                position: 'bottom',
                labels: {
                  color: PALETTE.text,
                  font: { family: CHART_FONT_FAMILY, size: 11, weight: 'bold' },
                  boxWidth: 10,
                  usePointStyle: true
                }
              }
            }
          }
        });
      }
    }
  }, [metrics]);

  // Cleanup Chart.js instances on unmount
  useEffect(() => {
    return () => {
      chartGpsInst.current?.destroy();
      chartGpsInst.current = null;
      chartConfInst.current?.destroy();
      chartConfInst.current = null;
      chartVisitorInst.current?.destroy();
      chartVisitorInst.current = null;
      chartChefInst.current?.destroy();
      chartChefInst.current = null;
    };
  }, []);

  // Données géolocalisées mémoïsées pour carte + indicateurs de troncature
  const { locatedClientsForMap, locatedVisitsForMap } = useMemo(() => {
    const clientsLoc = filteredRows
      .filter(
        (r) =>
          r.clientLat &&
          r.clientLng &&
          Math.abs(r.clientLat) <= 90 &&
          Math.abs(r.clientLng) <= 180 &&
          !(Math.abs(r.clientLat) < 0.001 && Math.abs(r.clientLng) < 0.001)
      )
      .sort((a, b) => b.nbVisites - a.nbVisites);

    const visitsLoc: Array<{ vis: VisiteItem; row?: VisiteClientRow }> = [];
    for (const r of filteredRows) {
      for (const v of r.visites) {
        if (
          v.hasCoords &&
          v.lat != null &&
          v.lng != null &&
          Math.abs(v.lat) <= 90 &&
          Math.abs(v.lng) <= 180
        ) {
          visitsLoc.push({ vis: v, row: r });
        }
      }
    }

    return { locatedClientsForMap: clientsLoc, locatedVisitsForMap: visitsLoc };
  }, [filteredRows]);

  const clientsTruncated =
    (mapLayerMode === 'clients' || mapLayerMode === 'both') &&
    locatedClientsForMap.length > MAX_VISITE_CLIENT_MARKERS;
  const visitsTruncated =
    (mapLayerMode === 'visites' || mapLayerMode === 'both') &&
    locatedVisitsForMap.length > MAX_VISITE_POINT_MARKERS;

  // 7. Carte interactive Leaflet (OpenStreetMap sans clé API)
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstance.current) {
      const map = L.map(mapContainerRef.current, { preferCanvas: true }).setView([35.8, 10.1], 7);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap',
        maxZoom: 19
      }).addTo(map);
      layerGroup.current = L.layerGroup().addTo(map);
      mapInstance.current = map;
    }

    if (layerGroup.current && mapInstance.current) {
      layerGroup.current.clearLayers();
      const boundsPoints: [number, number][] = [];

      if (mapLayerMode === 'clients' || mapLayerMode === 'both') {
        const prioritized = locatedClientsForMap.slice(0, MAX_VISITE_CLIENT_MARKERS);

        for (const r of prioritized) {
          const fill =
            r.statutConformite === 'Conforme (Sur site)'
              ? PALETTE.ok
              : r.statutConformite === 'Partiellement conforme'
              ? PALETTE.partial
              : r.statutConformite === 'Non conforme (Hors zone)'
              ? PALETTE.ko
              : PALETTE.unvisited;

          const marker = L.circleMarker([r.clientLat, r.clientLng], {
            radius: r.nbVisites > 0 ? 6 : 4.5,
            color: '#FFFFFF',
            weight: 1.5,
            fillColor: fill,
            fillOpacity: r.nbVisites > 0 ? 0.92 : 0.7
          });

          marker.bindTooltip(
            `<div style="font-family:Inter,sans-serif;font-size:11px;line-height:1.45">
              <b>${escapeHtml(r.nom)}</b> <span style="opacity:0.7">(#${escapeHtml(r.code)})</span><br/>
              Zone: ${escapeHtml(r.chef)} · Rep: ${escapeHtml(r.repr)}<br/>
              <b>${r.nbVisites} visite(s)</b> · ${r.nbSurSite} sur site / ${r.nbHorsZone} hors zone<br/>
              Statut: <b>${escapeHtml(r.statutConformite)}</b>
            </div>`
          );

          marker.on('click', () => setSelectedClient(r));
          layerGroup.current.addLayer(marker);
          boundsPoints.push([r.clientLat, r.clientLng]);
        }
      }

      if (mapLayerMode === 'visites' || mapLayerMode === 'both') {
        const sampleVisits = locatedVisitsForMap.slice(0, MAX_VISITE_POINT_MARKERS);
        for (const { vis, row } of sampleVisits) {
          const isOk = vis.statutGps === 'Sur site';
          const marker = L.circleMarker([vis.lat!, vis.lng!], {
            radius: mapLayerMode === 'both' ? 4 : 5.5,
            color: '#FFFFFF',
            weight: 1.2,
            fillColor: isOk ? PALETTE.ok : PALETTE.ko,
            fillOpacity: 0.9
          });

          const dist =
            row && row.clientLat && row.clientLng
              ? haversineMeters(row.clientLat, row.clientLng, vis.lat!, vis.lng!)
              : null;

          marker.bindTooltip(
            `<div style="font-family:Inter,sans-serif;font-size:11px;line-height:1.45">
              <b>Pointage : ${isOk ? 'Sur site' : 'Hors zone'}</b><br/>
              Client: ${escapeHtml(row?.nom || vis.clientNom || vis.codeClient)} (#${escapeHtml(vis.codeClient)})<br/>
              Date: ${escapeHtml(frDate(vis.date))} · Par: ${escapeHtml(resolveVisitorDisplayName(vis.visiteurEmail, vis.visiteurNom))}<br/>
              ${dist != null ? `Écart GPS: <b>${escapeHtml(formatDistance(dist))}</b>` : ''}
            </div>`
          );

          if (row) {
            marker.on('click', () => setSelectedClient(row));
          }
          layerGroup.current.addLayer(marker);

          if (mapLayerMode === 'both' && row && row.clientLat && row.clientLng && dist != null && dist > 150) {
            const line = L.polyline(
              [
                [row.clientLat, row.clientLng],
                [vis.lat!, vis.lng!]
              ],
              {
                color: isOk ? PALETTE.ok : PALETTE.ko,
                weight: 1.2,
                dashArray: '4 4',
                opacity: 0.55
              }
            );
            layerGroup.current.addLayer(line);
          }

          boundsPoints.push([vis.lat!, vis.lng!]);
        }
      }

      const tunisiaPoints = boundsPoints.filter(([la, lo]) => la >= 29 && la <= 38.5 && lo >= 6.5 && lo <= 13);
      const fitPts = tunisiaPoints.length > 0 ? tunisiaPoints : boundsPoints;
      if (fitPts.length > 0) {
        mapInstance.current.fitBounds(fitPts, { padding: [35, 35], maxZoom: 13 });
      }

      const timer = window.setTimeout(() => mapInstance.current?.invalidateSize(), 200);
      return () => window.clearTimeout(timer);
    }
  }, [locatedClientsForMap, locatedVisitsForMap, mapLayerMode]);

  // Cleanup & ResizeObserver Leaflet pour mobile/tablette
  useEffect(() => {
    const el = mapContainerRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        mapInstance.current?.invalidateSize();
      });
      observer.observe(el);
    }
    return () => {
      observer?.disconnect();
      mapInstance.current?.remove();
      mapInstance.current = null;
      layerGroup.current = null;
    };
  }, []);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedRows = sortedRows.slice(startIdx, startIdx + pageSize);

  const conformiteBadge = (status: VisiteClientRow['statutConformite']) => {
    if (status === 'Conforme (Sur site)') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'Partiellement conforme') return 'bg-amber-50 text-amber-700 border-amber-200';
    if (status === 'Non conforme (Hors zone)') return 'bg-rose-50 text-rose-700 border-rose-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
  };

  const hasData = (visiteData.clients?.length || 0) > 0 || (visiteData.visites?.length || 0) > 0;

  return (
    <div className="space-y-4 text-slate-900 font-['Inter',sans-serif] min-w-0">
      {/* Alerte erreur ou chargement initial visible sur smartphone */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-900 shadow-xs"
        >
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Impossible de charger les Visites Clients</div>
              <p className="text-rose-700 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Réessayer</span>
          </button>
        </div>
      )}

      {!hasData && isLoading && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col items-center justify-center text-center gap-3 shadow-xs">
          <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
          <div>
            <div className="text-sm font-bold text-slate-900">Chargement des Visites Clients...</div>
            <p className="text-xs text-slate-500 mt-1">
              Synchronisation de la Base Clients et des pointages terrain en cours.
            </p>
          </div>
        </div>
      )}

      {/* Header épuré style SaaS Fintech */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#0B0F17] text-emerald-400">
              <Lock className="w-3 h-3" />
              CONFIDENTIEL DIRECTION
            </span>
            <span className="text-[11px] text-slate-500 font-medium">
              Mise à jour : <span className="font-semibold text-slate-700">{visiteData.maj || 'En cours…'}</span>
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            Rapprochement Base Clients &amp; Conformité des Visites
          </h2>
          <p className="text-xs text-slate-500">
            Regroupement par client : <strong className="text-slate-800 tabular-nums">{fmt(visiteData.clients?.length || 0)}</strong> clients Base ↔{' '}
            <strong className="text-slate-800 tabular-nums">{fmt(visiteData.visites?.length || 0)}</strong> visites enregistrées
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Synchronisation...' : 'Actualiser Google Sheet'}</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={async () => {
              setIsExporting(true);
              setExportNotice(null);
              try {
                const res = await exportVisitesReconciliationExcel(sortedRows);
                if (!res.ok && res.message) {
                  setExportNotice(res.message);
                }
              } finally {
                setIsExporting(false);
              }
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExporting ? 'Export...' : 'Exporter Excel'}</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div role="status" className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-medium text-amber-900 flex items-center justify-between gap-2">
          <span>{exportNotice}</span>
          <button type="button" onClick={() => setExportNotice(null)} className="text-amber-700 hover:text-amber-900 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 6 KPI Cards — Blanc épuré + Bordure ardoise fine + Badges Émeraude / Rose / Ambre */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          {
            title: 'Clients Base',
            value: fmt(metrics.totalClients),
            badge: `${fmt(metrics.clientsActifs)} actifs`,
            badgeClass: 'bg-slate-100 text-slate-700',
            sub: `${fmt(metrics.totalClients - metrics.clientsActifs)} non actifs`,
            icon: Users,
            iconClass: 'text-slate-600 bg-slate-100'
          },
          {
            title: 'Clients Visités',
            value: fmt(metrics.clientsVisites),
            badge: `${pct(metrics.clientsVisites, metrics.totalClients)}%`,
            badgeClass: 'bg-emerald-50 text-emerald-700',
            sub: 'Couverture Base Client',
            icon: Check,
            iconClass: 'text-emerald-600 bg-emerald-50'
          },
          {
            title: 'Non Visités (0)',
            value: fmt(metrics.clientsNonVisites),
            badge: `${pct(metrics.clientsNonVisites, metrics.totalClients)}%`,
            badgeClass: 'bg-rose-50 text-rose-700',
            sub: 'Sans aucune visite',
            icon: AlertTriangle,
            iconClass: 'text-rose-600 bg-rose-50'
          },
          {
            title: 'Total Visites',
            value: fmt(metrics.totalVisites),
            badge: `${metrics.avgVisitesParClient}/clt`,
            badgeClass: 'bg-blue-50 text-blue-700',
            sub: 'Moyenne par client visité',
            icon: TrendingUp,
            iconClass: 'text-blue-600 bg-blue-50'
          },
          {
            title: 'Visites Sur Site',
            value: fmt(metrics.totalSurSite),
            badge: `${pct(metrics.totalSurSite, metrics.totalVisites)}%`,
            badgeClass: 'bg-emerald-50 text-emerald-700',
            sub: 'Taux conformité GPS',
            icon: MapPin,
            iconClass: 'text-emerald-600 bg-emerald-50'
          },
          {
            title: 'Visites Hors Zone',
            value: fmt(metrics.totalHorsZone),
            badge: `${pct(metrics.totalHorsZone, metrics.totalVisites)}%`,
            badgeClass: 'bg-rose-50 text-rose-700',
            sub: `dont ${fmt(metrics.totalSansGps)} sans GPS`,
            icon: AlertTriangle,
            iconClass: 'text-rose-600 bg-rose-50'
          }
        ].map((kpi) => {
          const IconComp = kpi.icon;
          return (
            <div
              key={kpi.title}
              className="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between hover:border-slate-300 transition"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-medium text-slate-500">{kpi.title}</span>
                <span className={`w-6 h-6 rounded-lg flex items-center justify-center ${kpi.iconClass}`}>
                  <IconComp className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-2 flex-wrap">
                <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{kpi.value}</span>
                <span className={`text-[11px] font-semibold px-1.5 py-0.5 rounded-md tabular-nums ${kpi.badgeClass}`}>
                  {kpi.badge}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 truncate">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Quick Filter Pills */}
      {onQuickFilterConformite && (
        <div className="flex items-center gap-2 flex-wrap bg-white border border-slate-200/90 rounded-2xl p-2.5 shadow-2xs">
          <span className="text-xs font-semibold text-slate-500 px-1.5">Conformité :</span>
          {[
            { label: `Tous (${fmt(allReconciledRows.length)})`, val: [] as string[], activeCls: 'bg-[#0B0F17] text-white border-[#0B0F17]' },
            { label: `Conformes (${fmt(metrics.clientsConformes)})`, val: ['Conforme (Sur site)'], activeCls: 'bg-emerald-600 text-white border-emerald-600' },
            { label: `Partiels (${fmt(metrics.clientsPartiels)})`, val: ['Partiellement conforme'], activeCls: 'bg-[#B45309] text-white border-[#B45309]' },
            { label: `Hors zone (${fmt(metrics.clientsNonConformes)})`, val: ['Non conforme (Hors zone)'], activeCls: 'bg-rose-600 text-white border-rose-600' },
            { label: `Non visités (${fmt(metrics.clientsNonVisites)})`, val: ['Non visité'], activeCls: 'bg-slate-700 text-white border-slate-700' }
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
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer tabular-nums ${
                  active
                    ? btn.activeCls
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Carte Interactive GPS */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center">
                <MapPin className="w-4 h-4" />
              </span>
              <span>Cartographie de Conformité &amp; Pointages GPS</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {fmt(metrics.clientsLocalises)} clients géolocalisés sur {fmt(metrics.totalClients)} · Cliquez sur un marqueur pour consulter le détail
            </p>
            {(clientsTruncated || visitsTruncated) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                {clientsTruncated && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    Clients affichés : {fmt(MAX_VISITE_CLIENT_MARKERS)} / {fmt(locatedClientsForMap.length)}
                  </span>
                )}
                {visitsTruncated && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    Pointages affichés : {fmt(MAX_VISITE_POINT_MARKERS)} / {fmt(locatedVisitsForMap.length)}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 w-full sm:w-auto">
            {[
              { id: 'clients' as const, label: 'Clients' },
              { id: 'visites' as const, label: 'Visites' },
              { id: 'both' as const, label: 'Rapprochement GPS' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMapLayerMode(m.id)}
                className={`flex-1 sm:flex-initial px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  mapLayerMode === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={mapContainerRef}
          className="h-[380px] sm:h-[430px] w-full rounded-xl z-0 overflow-hidden border border-slate-200"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 mt-3 pt-2.5 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Conforme (Sur site)
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Partiel
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Hors zone
            </span>
            <span className="flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400" /> Non visité
            </span>
          </div>
          {mapLayerMode === 'both' && (
            <span className="text-[11px] text-slate-500">
              Les pointillés relient la position client au pointage terrain si l&apos;écart dépasse 150 m.
            </span>
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Conformité GPS des Visites</h3>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
              {fmt(metrics.totalVisites)} visites
            </span>
          </div>
          <div className="h-[230px]">
            <canvas ref={chartGpsRef} />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Couverture Base Clients</h3>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
              {fmt(metrics.totalClients)} clients
            </span>
          </div>
          <div className="h-[230px]">
            <canvas ref={chartConfRef} />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Top Visiteurs — Sur site vs Hors zone</h3>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
              {metrics.byVisitor.length} visiteurs
            </span>
          </div>
          <div className="h-[280px]">
            <canvas ref={chartVisitorRef} />
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Couverture par Zone / Responsable</h3>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
              {metrics.byChef.length} zones
            </span>
          </div>
          <div className="h-[280px]">
            <canvas ref={chartChefRef} />
          </div>
        </div>
      </div>

      {/* Synthèse Rapprochement par Zone */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Synthèse Conformité &amp; Couverture par Zone</h3>
          <button
            type="button"
            onClick={() => setShowZoneSummary((s) => !s)}
            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer transition"
          >
            {showZoneSummary ? 'Masquer' : 'Afficher synthèse'}
          </button>
        </div>
        {showZoneSummary && (
          <div className="mt-3 overflow-x-auto max-h-[280px] rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0 text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Chef de Zone</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Clients Base</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Visités</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Non visités</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Couverture</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Total Visites</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Sur site</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Hors zone</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Conformité</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                {metrics.byChef.map((c) => {
                  const cov = pct(c.visitesClients, c.clients);
                  const conf = pct(c.surSite, c.totalVisites);
                  return (
                    <tr key={c.chef} className="hover:bg-slate-50/80 transition">
                      <td className="py-2 px-3 font-semibold text-slate-900">{c.chef}</td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-700">{fmt(c.clients)}</td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-700">{fmt(c.visitesClients)}</td>
                      <td className="py-2 px-3 text-right text-rose-600">{fmt(c.nonVisites)}</td>
                      <td className="py-2 px-3 text-right font-semibold">{cov}%</td>
                      <td className="py-2 px-3 text-right font-semibold">{fmt(c.totalVisites)}</td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-700">{fmt(c.surSite)}</td>
                      <td className="py-2 px-3 text-right text-rose-600">{fmt(c.horsZone)}</td>
                      <td className="py-2 px-3 text-right">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          conf >= 50 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : conf > 0 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200'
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

      {/* Regroupement par Client — Tableau / Cartes */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Regroupement par Client (Base Client ↔ Visite)
            </h3>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
              {fmt(sortedRows.length)} client{sortedRows.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs flex-wrap">
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Tableau</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  viewMode === 'cards' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cartes</span>
              </button>
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 font-semibold text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="nbVisites">Tri : Nb visites</option>
              <option value="taux">Tri : Conformité GPS</option>
              <option value="derniereVisite">Tri : Dernière visite</option>
              <option value="ca26">Tri : CA 2026</option>
              <option value="nom">Tri : Nom client</option>
            </select>

            <button
              type="button"
              onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-700 cursor-pointer hover:bg-slate-100"
            >
              {sortDir === 'desc' ? '↓ Desc' : '↑ Asc'}
            </button>

            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 font-semibold text-slate-700 focus:outline-none cursor-pointer"
            >
              <option value={25}>25 / p.</option>
              <option value={50}>50 / p.</option>
              <option value={100}>100 / p.</option>
              <option value={200}>200 / p.</option>
            </select>
          </div>
        </div>

        {viewMode === 'cards' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {paginatedRows.length === 0 ? (
              <div className="col-span-full py-10 text-center text-slate-400 font-medium">
                {isLoading ? 'Synchronisation en cours…' : 'Aucun client ne correspond aux filtres.'}
              </div>
            ) : (
              paginatedRows.map((r) => (
                <div
                  key={r.code}
                  onClick={() => setSelectedClient(r)}
                  className="rounded-xl bg-white hover:bg-slate-50/70 border border-slate-200 p-3.5 transition cursor-pointer flex flex-col justify-between gap-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">{r.nom}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        #{r.code} · {r.statutClient} {r.classe !== '—' ? `· Cl. ${r.classe}` : ''}
                      </div>
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${conformiteBadge(r.statutConformite)}`}>
                      {r.statutConformite}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-500 truncate">
                    {r.chef} · {r.cdr} · {r.repr}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs tabular-nums">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-semibold">
                        {r.nbVisites} vis.
                      </span>
                      {r.nbVisites > 0 && (
                        <span className="font-semibold">
                          <span className="text-emerald-600">{r.nbSurSite} ok</span> ·{' '}
                          <span className="text-rose-600">{r.nbHorsZone} hz</span> ({r.tauxConformite}%)
                        </span>
                      )}
                    </div>
                    <span className="font-semibold text-slate-900">{fmt(r.ca26)} TND</span>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                <tr>
                  <th onClick={() => handleSort('nom')} className="py-3 px-3 font-semibold cursor-pointer hover:text-slate-900 whitespace-nowrap">
                    Client {sortBy === 'nom' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Zone · Représentant</th>
                  <th onClick={() => handleSort('nbVisites')} className="py-3 px-3 text-center font-semibold cursor-pointer hover:text-slate-900 whitespace-nowrap">
                    Visites {sortBy === 'nbVisites' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th onClick={() => handleSort('taux')} className="py-3 px-3 font-semibold cursor-pointer hover:text-slate-900 whitespace-nowrap">
                    Conformité GPS {sortBy === 'taux' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="py-3 px-3 font-semibold whitespace-nowrap">Statut</th>
                  <th onClick={() => handleSort('derniereVisite')} className="py-3 px-3 font-semibold cursor-pointer hover:text-slate-900 whitespace-nowrap">
                    Dernière visite {sortBy === 'derniereVisite' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th onClick={() => handleSort('ca26')} className="py-3 px-3 text-right font-semibold cursor-pointer hover:text-slate-900 whitespace-nowrap">
                    CA 2026 {sortBy === 'ca26' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="py-3 px-3 text-center font-semibold">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                {paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400 font-medium">
                      {isLoading
                        ? 'Chargement et rapprochement en direct de la Base Clients et des Visites...'
                        : 'Aucun client ne correspond aux filtres sélectionnés.'}
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((r) => (
                    <tr
                      key={r.code}
                      onClick={() => setSelectedClient(r)}
                      className="hover:bg-slate-50/80 transition cursor-pointer"
                    >
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <div className="font-semibold text-slate-900 truncate" title={r.nom}>
                          {r.nom}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="font-mono text-[10px] font-medium px-1.5 rounded bg-slate-100 text-slate-600">
                            #{r.code}
                          </span>
                          <span className={`text-[10px] font-medium px-1.5 rounded ${
                            r.statutClient.toLowerCase() === 'actif' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                          }`}>
                            {r.statutClient}
                          </span>
                          {r.classe && r.classe !== '—' && (
                            <span className="text-[10px] text-slate-400">Cl. {r.classe}</span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 max-w-[200px]">
                        <div className="font-medium text-slate-800 truncate">{r.chef}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {r.cdr !== '—' ? `${r.cdr} · ` : ''}{r.repr}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-flex items-center justify-center min-w-[34px] px-2 py-0.5 rounded-lg font-mono text-xs font-semibold ${
                            r.nbVisites > 0 ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {r.nbVisites}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 min-w-[160px]">
                        {r.nbVisites === 0 ? (
                          <span className="text-[11px] text-slate-400">—</span>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className="text-emerald-600">{r.nbSurSite} ok</span>
                              <span className="text-rose-600">{r.nbHorsZone} hz</span>
                              <span className="text-slate-900">{r.tauxConformite}%</span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden flex">
                              <div style={{ width: `${r.tauxConformite || 0}%` }} className="bg-emerald-500 h-full" />
                              <div style={{ width: `${pct(r.nbHorsZone, r.nbVisites)}%` }} className="bg-rose-500 h-full" />
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${conformiteBadge(r.statutConformite)}`}>
                          {r.statutConformite}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 max-w-[230px]">
                        {r.nbVisites === 0 ? (
                          <span className="text-[11px] text-slate-400">—</span>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-800 flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-400" />
                              <span>{frDate(r.derniereVisite)}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate" title={r.visiteursSummary.map((v) => `${v.nom} (${v.total})`).join(', ')}>
                              {r.visiteursSummary.map((v) => `${v.nom} (${v.total})`).join(', ')}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{fmt(r.ca26)} TND</div>
                        <div className="text-[10px] text-slate-400">{r.nbrFrz} frigo{r.nbrFrz > 1 ? 's' : ''}</div>
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedClient(r);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-700 transition cursor-pointer"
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
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="font-medium text-slate-500 tabular-nums">
              Affichage {fmt(startIdx + 1)}–{fmt(Math.min(startIdx + pageSize, sortedRows.length))} sur {fmt(sortedRows.length)} clients
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage(1)}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1 rounded-lg bg-[#0B0F17] text-white font-semibold tabular-nums">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Détail Client */}
      {selectedClient && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="visite-client-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
          onClick={() => setSelectedClient(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#0B0F17] text-white flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-slate-800 text-slate-200">
                    Code #{selectedClient.code}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    {selectedClient.statutClient}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${conformiteBadge(selectedClient.statutConformite)}`}>
                    {selectedClient.statutConformite}
                  </span>
                </div>
                <h3 id="visite-client-modal-title" className="text-base sm:text-lg font-bold mt-1.5">{selectedClient.nom}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Zone : {selectedClient.chef} · Délégation : {selectedClient.cdr} · Représentant : {selectedClient.repr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedClient(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs bg-slate-50/40">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase">Total Visites</div>
                  <div className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">{selectedClient.nbVisites}</div>
                  <div className="text-[11px] text-slate-500">
                    {selectedClient.nbSurSite} sur site · {selectedClient.nbHorsZone} hors zone
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase">Conformité GPS</div>
                  <div className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
                    {selectedClient.tauxConformite != null ? `${selectedClient.tauxConformite}%` : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {selectedClient.nbSansGps} sans coord. (0,0)
                  </div>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase">CA 2026 / 2025</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5 tabular-nums">{fmt(selectedClient.ca26)} TND</div>
                  <div className="text-[11px] text-slate-500 tabular-nums">2025 : {fmt(selectedClient.ca25)} TND</div>
                </div>
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <div className="text-[10px] font-semibold text-slate-400 uppercase">GPS Client Officiel</div>
                  {selectedClient.clientLat && selectedClient.clientLng ? (
                    <a
                      href={`https://www.google.com/maps?q=${selectedClient.clientLat},${selectedClient.clientLng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 mt-1 font-semibold text-emerald-600 hover:underline"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Voir sur Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <div className="text-[11px] text-rose-600 font-semibold mt-1">GPS Base manquant</div>
                  )}
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Routing: {selectedClient.routing} · {selectedClient.nbrFrz} frigo(s)
                  </div>
                </div>
              </div>

              {selectedClient.visiteursSummary.length > 0 && (
                <div className="rounded-xl bg-white border border-slate-200 p-3">
                  <div className="font-bold text-slate-900 mb-2">Répartition par Visiteur</div>
                  <div className="flex flex-wrap gap-2">
                    {selectedClient.visiteursSummary.map((vs) => (
                      <div
                        key={vs.email}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2 tabular-nums"
                      >
                        <span className="font-semibold text-slate-800">{vs.nom}</span>
                        <span className="font-mono font-bold px-1.5 rounded bg-slate-900 text-white">
                          {vs.total}
                        </span>
                        <span className="text-emerald-600 font-semibold">{vs.surSite} ok</span>
                        <span className="text-rose-600 font-semibold">{vs.horsZone} hz</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-bold text-slate-900 text-sm mb-2">
                  Historique détaillé des visites ({selectedClient.visites.length})
                </h4>
                {selectedClient.visites.length === 0 ? (
                  <div className="p-6 text-center rounded-xl bg-white border border-slate-200 text-slate-500 font-medium">
                    Ce client n&apos;a aucune visite enregistrée sur la période sélectionnée.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 text-[11px] uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold">Date</th>
                          <th className="py-2.5 px-3 font-semibold">ID Visite</th>
                          <th className="py-2.5 px-3 font-semibold">Visiteur</th>
                          <th className="py-2.5 px-3 font-semibold">Statut GPS</th>
                          <th className="py-2.5 px-3 font-semibold">Position Pointage</th>
                          <th className="py-2.5 px-3 text-right font-semibold">Écart vs Client</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white tabular-nums">
                        {selectedClient.visites.map((v) => {
                          const dist =
                            v.hasCoords && v.lat != null && v.lng != null && selectedClient.clientLat && selectedClient.clientLng
                              ? haversineMeters(selectedClient.clientLat, selectedClient.clientLng, v.lat, v.lng)
                              : null;
                          return (
                            <tr key={v.id} className="hover:bg-slate-50/70">
                              <td className="py-2 px-3 font-semibold text-slate-900 whitespace-nowrap">{frDate(v.date)}</td>
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{v.id}</td>
                              <td className="py-2 px-3">
                                <div className="font-semibold text-slate-900">{resolveVisitorDisplayName(v.visiteurEmail, v.visiteurNom)}</div>
                                <div className="text-[10px] text-slate-400">{v.visiteurEmail || '—'}</div>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                    v.statutGps === 'Sur site'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : v.statutGps === 'Hors zone'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {v.statutGps === 'Sur site' ? 'Sur site' : v.statutGps === 'Hors zone' ? 'Hors zone' : 'Non spécifié'}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px]">
                                {v.hasCoords && v.lat != null && v.lng != null ? (
                                  <a
                                    href={`https://www.google.com/maps?q=${v.lat},${v.lng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 text-emerald-600 font-semibold hover:underline"
                                  >
                                    <span>{v.positionRaw}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                ) : (
                                  <span className="text-rose-600">{v.positionRaw || '—'}</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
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
