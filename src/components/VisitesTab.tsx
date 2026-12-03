import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Chart as ChartJS, registerables } from 'chart.js';
import L from 'leaflet';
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
  LayoutGrid,
  Table,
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
  contour: '#2C221E',
  espresso: '#231B16',
  mocha: '#6E5A4F',
  canvas: '#F6EFE8',
  ivory: '#FDFBF8',
  sand: '#F3E7DC',
  latte: '#EFE1D2',
  blush: '#F4E1DA',
  sageNude: '#E7EEE5',
  clay: '#F1D4CE',
  ok: '#4B7A5A',
  partial: '#C89248',
  ko: '#B85046',
  unvisited: '#8E7A6B'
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
  const [showZoneSummary, setShowZoneSummary] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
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

    // Clients visités absents de la Base Clients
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

  // 6. Rendu des Graphiques
  useEffect(() => {
    if (chartGpsRef.current) {
      if (chartGpsInst.current) chartGpsInst.current.destroy();
      chartGpsInst.current = new ChartJS(chartGpsRef.current, {
        type: 'doughnut',
        data: {
          labels: ['Sur site (Conforme)', 'Hors zone', 'Non spécifié'],
          datasets: [
            {
              data: [metrics.totalSurSite, metrics.totalHorsZone, metrics.totalNonSpec],
              backgroundColor: [NUDE_COLORS.ok, NUDE_COLORS.ko, NUDE_COLORS.partial],
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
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
          labels: ['Conforme 100%', 'Partiel', 'Hors zone', 'Non visités'],
          datasets: [
            {
              data: [
                metrics.clientsConformes,
                metrics.clientsPartiels,
                metrics.clientsNonConformes,
                metrics.clientsNonVisites
              ],
              backgroundColor: [NUDE_COLORS.ok, NUDE_COLORS.partial, NUDE_COLORS.ko, '#D8C9BC'],
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1.5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '66%',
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
              borderWidth: 1,
              borderRadius: 5
            },
            {
              label: 'Hors zone',
              data: topVis.map((v) => v.horsZone),
              backgroundColor: NUDE_COLORS.ko,
              borderColor: NUDE_COLORS.contour,
              borderWidth: 1,
              borderRadius: 5
            }
          ]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { stacked: true, grid: { color: 'rgba(44,34,30,0.07)' }, ticks: { color: NUDE_COLORS.espresso, font: { size: 10 } } },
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
            { label: 'Conformes', data: topChefs.map((c) => c.conformes), backgroundColor: NUDE_COLORS.ok, borderColor: NUDE_COLORS.contour, borderWidth: 1 },
            { label: 'Partiels', data: topChefs.map((c) => c.partiels), backgroundColor: NUDE_COLORS.partial, borderColor: NUDE_COLORS.contour, borderWidth: 1 },
            { label: 'Non conformes', data: topChefs.map((c) => c.nonConformes), backgroundColor: NUDE_COLORS.ko, borderColor: NUDE_COLORS.contour, borderWidth: 1 },
            { label: 'Non visités', data: topChefs.map((c) => c.nonVisites), backgroundColor: '#D8C9BC', borderColor: NUDE_COLORS.contour, borderWidth: 1 }
          ]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { stacked: true, grid: { color: 'rgba(44,34,30,0.07)' }, ticks: { color: NUDE_COLORS.espresso, font: { size: 10 } } },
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

  // 7. Carte interactive Leaflet (Base Client + Pointages Visites GPS)
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstance.current) {
      const map = L.map(mapContainerRef.current, { preferCanvas: true }).setView([35.8, 10.1], 7);
      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '© OpenStreetMap · © CARTO',
        maxZoom: 18
      }).addTo(map);
      layerGroup.current = L.layerGroup().addTo(map);
      mapInstance.current = map;
    }

    if (layerGroup.current && mapInstance.current) {
      layerGroup.current.clearLayers();
      const boundsPoints: [number, number][] = [];

      // Couche Clients Base (colorée par conformité)
      if (mapLayerMode === 'clients' || mapLayerMode === 'both') {
        const locatedClients = filteredRows.filter(
          (r) =>
            r.clientLat &&
            r.clientLng &&
            Math.abs(r.clientLat) <= 90 &&
            Math.abs(r.clientLng) <= 180 &&
            !(Math.abs(r.clientLat) < 0.001 && Math.abs(r.clientLng) < 0.001)
        );
        // Prioriser les clients visités en premier pour ne pas les couper si > 1800
        const prioritized = [...locatedClients].sort((a, b) => b.nbVisites - a.nbVisites).slice(0, 1800);

        for (const r of prioritized) {
          const fill =
            r.statutConformite === 'Conforme (Sur site)'
              ? NUDE_COLORS.ok
              : r.statutConformite === 'Partiellement conforme'
              ? NUDE_COLORS.partial
              : r.statutConformite === 'Non conforme (Hors zone)'
              ? NUDE_COLORS.ko
              : NUDE_COLORS.unvisited;

          const marker = L.circleMarker([r.clientLat, r.clientLng], {
            radius: r.nbVisites > 0 ? 6.5 : 4.5,
            color: NUDE_COLORS.contour,
            weight: 1.5,
            fillColor: fill,
            fillOpacity: r.nbVisites > 0 ? 0.92 : 0.65
          });

          marker.bindTooltip(
            `<div style="font-family:sans-serif;font-size:11px;line-height:1.4">
              <b>${r.nom}</b> <span style="opacity:0.75">(#${r.code})</span><br/>
              Zone: ${r.chef} · Rep: ${r.repr}<br/>
              <b>${r.nbVisites} visite(s)</b> · ${r.nbSurSite} ✅ / ${r.nbHorsZone} ❌<br/>
              Statut: <b>${r.statutConformite}</b>
            </div>`
          );

          marker.on('click', () => setSelectedClient(r));
          layerGroup.current.addLayer(marker);
          boundsPoints.push([r.clientLat, r.clientLng]);
        }
      }

      // Couche Pointages Visites GPS (coordonnées réelles du terrain)
      if (mapLayerMode === 'visites' || mapLayerMode === 'both') {
        const clientLookup = new Map<string, VisiteClientRow>();
        filteredRows.forEach((r) => clientLookup.set(r.code, r));

        const locatedVisits: Array<{ vis: VisiteItem; row?: VisiteClientRow }> = [];
        for (const r of filteredRows) {
          for (const v of r.visites) {
            if (v.hasCoords && v.lat != null && v.lng != null) {
              locatedVisits.push({ vis: v, row: r });
            }
          }
        }

        const sampleVisits = locatedVisits.slice(0, 1500);
        for (const { vis, row } of sampleVisits) {
          const isOk = vis.statutGps === 'Sur site';
          const marker = L.circleMarker([vis.lat!, vis.lng!], {
            radius: mapLayerMode === 'both' ? 4 : 5.5,
            color: NUDE_COLORS.contour,
            weight: 1.2,
            fillColor: isOk ? '#2E8B57' : '#D94B43',
            fillOpacity: 0.85
          });

          const dist =
            row && row.clientLat && row.clientLng
              ? haversineMeters(row.clientLat, row.clientLng, vis.lat!, vis.lng!)
              : null;

          marker.bindTooltip(
            `<div style="font-family:sans-serif;font-size:11px;line-height:1.4">
              <b>Pointage ${isOk ? '✅ Sur site' : '❌ Hors zone'}</b><br/>
              Client: ${row?.nom || vis.clientNom || vis.codeClient} (#${vis.codeClient})<br/>
              Date: ${frDate(vis.date)} · Par: ${resolveVisitorDisplayName(vis.visiteurEmail, vis.visiteurNom)}<br/>
              ${dist != null ? `Écart GPS: <b>${formatDistance(dist)}</b>` : ''}
            </div>`
          );

          if (row) {
            marker.on('click', () => setSelectedClient(row));
          }
          layerGroup.current.addLayer(marker);

          // Tracer un fin trait pointillé entre client et pointage si mode "both" et écart existant
          if (mapLayerMode === 'both' && row && row.clientLat && row.clientLng && dist != null && dist > 150) {
            const line = L.polyline(
              [
                [row.clientLat, row.clientLng],
                [vis.lat!, vis.lng!]
              ],
              {
                color: isOk ? NUDE_COLORS.ok : NUDE_COLORS.ko,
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

      if (boundsPoints.length > 0) {
        mapInstance.current.fitBounds(boundsPoints, { padding: [35, 35], maxZoom: 13 });
      }
      setTimeout(() => mapInstance.current?.invalidateSize(), 200);
    }
  }, [filteredRows, mapLayerMode]);

  // Pagination slice
  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedRows = sortedRows.slice(startIdx, startIdx + pageSize);

  const conformiteBadge = (status: VisiteClientRow['statutConformite']) => {
    if (status === 'Conforme (Sur site)') return 'bg-[#DCE8DC] text-[#1C4026] border-[#2C221E]';
    if (status === 'Partiellement conforme') return 'bg-[#F5E7CE] text-[#5C3D0C] border-[#2C221E]';
    if (status === 'Non conforme (Hors zone)') return 'bg-[#F2D5CF] text-[#6B1F1B] border-[#2C221E]';
    return 'bg-[#EBE2D9] text-[#4C3F37] border-[#2C221E]';
  };

  return (
    <div className="space-y-4 text-[#231B16]">
      {/* Hero Confidential Header — Modern Nude + Dark Contour */}
      <div className="rounded-3xl bg-gradient-to-br from-[#FDFBF8] via-[#F8EFE6] to-[#F1E2D4] border-[1.5px] border-[#2C221E] p-4 sm:p-5 shadow-[0_10px_28px_-10px_rgba(44,34,30,0.16)] flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#2C221E] text-[#FAF3EC] tracking-wide">
              <Lock className="w-3 h-3 text-[#E7C6B1]" />
              CONFIDENTIEL DIRECTION
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-[#F3E7DC] text-[#2C221E] border border-[#2C221E]/60">
              <ShieldCheck className="w-3.5 h-3.5 text-[#4B7A5A]" />
              Sofiene Gafsi · Oubaiedallah · Yosra Dallegi
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#231B16] tracking-tight">
            Rapprochement Base Clients &amp; Conformité des Visites Terrain
          </h2>
          <p className="text-xs text-[#6E5A4F]">
            Regroupement par client : <strong className="text-[#231B16]">{fmt(visiteData.clients?.length || 0)}</strong> clients Base (Google Sheet) ↔{' '}
            <strong className="text-[#231B16]">{fmt(visiteData.visites?.length || 0)}</strong> visites · Mise à jour :{' '}
            <span className="font-semibold text-[#231B16]">{visiteData.maj || 'Synchronisation…'}</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold bg-[#FAF3EC] hover:bg-[#EFE1D2] text-[#231B16] border-[1.5px] border-[#2C221E] shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Synchronisation...' : 'Actualiser Google Sheet'}</span>
          </button>

          <button
            type="button"
            onClick={() => exportVisitesReconciliationExcel(sortedRows)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold bg-[#2C221E] hover:bg-[#3F312B] text-[#FDFBF8] border-[1.5px] border-[#2C221E] shadow-sm transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#E7C6B1]" />
            <span>Exporter Excel</span>
          </button>
        </div>
      </div>

      {/* 6 KPI Cards — Modern Nude Palette with Dark Contours */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          {
            title: 'Base Clients',
            value: fmt(metrics.totalClients),
            sub: `${fmt(metrics.clientsActifs)} actifs · ${fmt(metrics.totalClients - metrics.clientsActifs)} inactifs`,
            bg: 'from-[#FDFBF8] to-[#F5EAE0]',
            valColor: 'text-[#231B16]',
            iconBg: 'bg-[#EFE1D2]'
          },
          {
            title: 'Clients Visités',
            value: fmt(metrics.clientsVisites),
            sub: `${pct(metrics.clientsVisites, metrics.totalClients)}% couverture base`,
            bg: 'from-[#F6FAF6] to-[#E6EFE5]',
            valColor: 'text-[#1C4026]',
            iconBg: 'bg-[#DCE8DC]'
          },
          {
            title: 'Non Visités (0)',
            value: fmt(metrics.clientsNonVisites),
            sub: `${pct(metrics.clientsNonVisites, metrics.totalClients)}% sans visite`,
            bg: 'from-[#FCF6F4] to-[#F4E1DA]',
            valColor: 'text-[#6B1F1B]',
            iconBg: 'bg-[#F2D5CF]'
          },
          {
            title: 'Total Visites',
            value: fmt(metrics.totalVisites),
            sub: `Moy. ${metrics.avgVisitesParClient} visite / client`,
            bg: 'from-[#FAF4ED] to-[#EFE1D2]',
            valColor: 'text-[#231B16]',
            iconBg: 'bg-[#E5D3C0]'
          },
          {
            title: 'Visites Sur Site',
            value: fmt(metrics.totalSurSite),
            sub: `${pct(metrics.totalSurSite, metrics.totalVisites)}% Conformité GPS`,
            bg: 'from-[#F4FAF5] to-[#DCE8DC]',
            valColor: 'text-[#1C4026]',
            iconBg: 'bg-[#C8DFCA]'
          },
          {
            title: 'Visites Hors Zone',
            value: fmt(metrics.totalHorsZone),
            sub: `dont ${fmt(metrics.totalSansGps)} sans GPS (0,0)`,
            bg: 'from-[#FDF4F2] to-[#F2D5CF]',
            valColor: 'text-[#6B1F1B]',
            iconBg: 'bg-[#EBC0B8]'
          }
        ].map((kpi) => (
          <div
            key={kpi.title}
            className={`rounded-2xl bg-gradient-to-br ${kpi.bg} border-[1.5px] border-[#2C221E] p-3.5 shadow-[0_6px_16px_-8px_rgba(44,34,30,0.18)] flex flex-col justify-between transition hover:-translate-y-0.5`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#6E5A4F]">{kpi.title}</span>
              <span className={`w-2.5 h-2.5 rounded-full border border-[#2C221E] ${kpi.iconBg}`} />
            </div>
            <div className={`text-2xl font-black tracking-tight mt-1.5 ${kpi.valColor}`}>{kpi.value}</div>
            <div className="text-[11px] font-semibold text-[#5E4D44] mt-1 truncate">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Quick Filter Pills */}
      {onQuickFilterConformite && (
        <div className="flex items-center gap-2 flex-wrap bg-[#FDFBF8] border-[1.5px] border-[#2C221E] rounded-2xl p-2.5 shadow-xs">
          <span className="text-xs font-bold text-[#6E5A4F] px-1.5">Filtre rapide :</span>
          {[
            { label: `Tous (${fmt(allReconciledRows.length)})`, val: [] as string[], style: 'bg-[#F3E7DC] text-[#231B16]' },
            { label: `✅ Conformes (${fmt(metrics.clientsConformes)})`, val: ['Conforme (Sur site)'], style: 'bg-[#DCE8DC] text-[#1C4026]' },
            { label: `⚠️ Partiels (${fmt(metrics.clientsPartiels)})`, val: ['Partiellement conforme'], style: 'bg-[#F5E7CE] text-[#5C3D0C]' },
            { label: `❌ Hors zone (${fmt(metrics.clientsNonConformes)})`, val: ['Non conforme (Hors zone)'], style: 'bg-[#F2D5CF] text-[#6B1F1B]' },
            { label: `⭕ Non visités (${fmt(metrics.clientsNonVisites)})`, val: ['Non visité'], style: 'bg-[#EBE2D9] text-[#4C3F37]' }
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
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border-[1.5px] border-[#2C221E] transition cursor-pointer ${
                  active
                    ? 'bg-[#2C221E] text-[#FDFBF8] shadow-xs'
                    : `${btn.style} hover:opacity-85`
                }`}
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Carte Interactive GPS — Rapprochement & Conformité */}
      <div className="rounded-3xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-4 shadow-[0_10px_28px_-10px_rgba(44,34,30,0.14)]">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-[#231B16] flex items-center gap-2">
              <span className="w-7 h-7 rounded-xl bg-[#EFE1D2] border border-[#2C221E] flex items-center justify-center">
                <MapPin className="w-4 h-4 text-[#2C221E]" />
              </span>
              <span>Cartographie de Conformité &amp; Pointages GPS</span>
            </h3>
            <p className="text-xs text-[#6E5A4F] mt-0.5">
              {fmt(metrics.clientsLocalises)} clients géolocalisés sur {fmt(metrics.totalClients)} · Cliquez sur un point pour ouvrir la fiche détaillée
            </p>
          </div>

          <div className="flex items-center gap-1 bg-[#F3E7DC] p-1 rounded-xl border-[1.5px] border-[#2C221E]">
            {[
              { id: 'clients' as const, label: 'Clients (Base)' },
              { id: 'visites' as const, label: 'Pointages Visites' },
              { id: 'both' as const, label: 'Rapprochement GPS' }
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMapLayerMode(m.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mapLayerMode === m.id
                    ? 'bg-[#2C221E] text-[#FDFBF8] shadow-xs'
                    : 'text-[#231B16] hover:bg-[#FDFBF8]/70'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={mapContainerRef}
          className="h-[380px] sm:h-[430px] w-full rounded-2xl z-0 overflow-hidden border-[1.5px] border-[#2C221E]"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#5E4D44] mt-3 pt-2.5 border-t border-[#2C221E]/15">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-full bg-[#4B7A5A] border border-[#2C221E]" /> Conforme (Sur site)
            </span>
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-full bg-[#C89248] border border-[#2C221E]" /> Partiel
            </span>
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-full bg-[#B85046] border border-[#2C221E]" /> Hors zone
            </span>
            <span className="flex items-center gap-1.5 font-semibold">
              <span className="w-3 h-3 rounded-full bg-[#8E7A6B] border border-[#2C221E]" /> Non visité
            </span>
          </div>
          {mapLayerMode === 'both' && (
            <span className="text-[11px] font-semibold text-[#6E5A4F]">
              Les pointillés relient la position client au pointage terrain lorsque l&apos;écart dépasse 150 m.
            </span>
          )}
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-3xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-4 shadow-[0_8px_22px_-10px_rgba(44,34,30,0.14)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Conformité GPS des Visites</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3E7DC] border border-[#2C221E]">
              {fmt(metrics.totalVisites)} visites
            </span>
          </div>
          <div className="h-[230px]">
            <canvas ref={chartGpsRef} />
          </div>
        </div>

        <div className="rounded-3xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-4 shadow-[0_8px_22px_-10px_rgba(44,34,30,0.14)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Couverture Base Clients</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3E7DC] border border-[#2C221E]">
              {fmt(metrics.totalClients)} clients
            </span>
          </div>
          <div className="h-[230px]">
            <canvas ref={chartConfRef} />
          </div>
        </div>

        <div className="rounded-3xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-4 shadow-[0_8px_22px_-10px_rgba(44,34,30,0.14)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Top Visiteurs — Sur site vs Hors zone</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3E7DC] border border-[#2C221E]">
              {metrics.byVisitor.length} visiteurs
            </span>
          </div>
          <div className="h-[280px]">
            <canvas ref={chartVisitorRef} />
          </div>
        </div>

        <div className="rounded-3xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-4 shadow-[0_8px_22px_-10px_rgba(44,34,30,0.14)]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-extrabold text-[#231B16]">Couverture par Zone / Responsable</h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F3E7DC] border border-[#2C221E]">
              {metrics.byChef.length} zones
            </span>
          </div>
          <div className="h-[280px]">
            <canvas ref={chartChefRef} />
          </div>
        </div>
      </div>

      {/* Synthèse Rapprochement par Zone */}
      <div className="rounded-3xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-4 shadow-[0_8px_22px_-10px_rgba(44,34,30,0.14)]">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-[#231B16]">Synthèse Conformité &amp; Couverture par Zone</h3>
          <button
            type="button"
            onClick={() => setShowZoneSummary((s) => !s)}
            className="text-xs font-bold px-3 py-1.5 rounded-xl bg-[#F3E7DC] border border-[#2C221E] cursor-pointer hover:bg-[#E7D6C6] transition"
          >
            {showZoneSummary ? 'Masquer tableau zone' : 'Afficher synthèse par zone'}
          </button>
        </div>
        {showZoneSummary && (
          <div className="mt-3 overflow-x-auto max-h-[280px] rounded-2xl border-[1.5px] border-[#2C221E]">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#2C221E] text-[#FDFBF8] sticky top-0">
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
              <tbody className="divide-y divide-[#2C221E]/15 bg-[#FDFBF8]">
                {metrics.byChef.map((c) => {
                  const cov = pct(c.visitesClients, c.clients);
                  const conf = pct(c.surSite, c.totalVisites);
                  return (
                    <tr key={c.chef} className="hover:bg-[#F5EBE1] transition">
                      <td className="py-2 px-3 font-bold text-[#231B16]">{c.chef}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{fmt(c.clients)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[#1C4026]">{fmt(c.visitesClients)}</td>
                      <td className="py-2 px-3 text-right font-mono text-[#6B1F1B]">{fmt(c.nonVisites)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{cov}%</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{fmt(c.totalVisites)}</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-[#1C4026]">{fmt(c.surSite)}</td>
                      <td className="py-2 px-3 text-right font-mono text-[#6B1F1B]">{fmt(c.horsZone)}</td>
                      <td className="py-2 px-3 text-right">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border border-[#2C221E] ${
                          conf >= 50 ? 'bg-[#DCE8DC] text-[#1C4026]' : conf > 0 ? 'bg-[#F5E7CE] text-[#5C3D0C]' : 'bg-[#F2D5CF] text-[#6B1F1B]'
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

      {/* Regroupement par Client — Tableau ou Cartes */}
      <div className="rounded-3xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-4 shadow-[0_10px_28px_-10px_rgba(44,34,30,0.14)]">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm sm:text-base font-extrabold text-[#231B16]">
              Regroupement par Client (Rapprochement Base Client ↔ Visite)
            </h3>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#2C221E] text-[#FDFBF8]">
              {fmt(sortedRows.length)} client{sortedRows.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs flex-wrap">
            <div className="flex items-center gap-1 bg-[#F3E7DC] p-0.5 rounded-xl border border-[#2C221E]">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  viewMode === 'table' ? 'bg-[#2C221E] text-[#FDFBF8]' : 'text-[#231B16]'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Tableau</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  viewMode === 'cards' ? 'bg-[#2C221E] text-[#FDFBF8]' : 'text-[#231B16]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cartes</span>
              </button>
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-[#F3E7DC] border border-[#2C221E] rounded-xl px-2.5 py-1.5 font-bold text-[#231B16] focus:outline-none cursor-pointer"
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
              className="px-2.5 py-1.5 rounded-xl bg-[#F3E7DC] border border-[#2C221E] font-bold cursor-pointer hover:bg-[#E7D6C6]"
            >
              {sortDir === 'desc' ? '↓ Desc' : '↑ Asc'}
            </button>

            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-[#F3E7DC] border border-[#2C221E] rounded-xl px-2 py-1.5 font-bold text-[#231B16] focus:outline-none cursor-pointer"
            >
              <option value={25}>25 / p.</option>
              <option value={50}>50 / p.</option>
              <option value={100}>100 / p.</option>
              <option value={200}>200 / p.</option>
            </select>
          </div>
        </div>

        {/* Vue Cartes Moderne */}
        {viewMode === 'cards' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {paginatedRows.length === 0 ? (
              <div className="col-span-full py-10 text-center text-[#6E5A4F] font-semibold">
                {isLoading ? 'Synchronisation en cours…' : 'Aucun client ne correspond aux filtres.'}
              </div>
            ) : (
              paginatedRows.map((r) => (
                <div
                  key={r.code}
                  onClick={() => setSelectedClient(r)}
                  className="rounded-2xl bg-[#FAF4ED] hover:bg-[#F3E7DC] border-[1.5px] border-[#2C221E] p-3.5 transition cursor-pointer flex flex-col justify-between gap-2.5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-[#231B16] truncate">{r.nom}</div>
                      <div className="text-[11px] font-mono text-[#6E5A4F]">
                        #{r.code} · {r.statutClient} {r.classe !== '—' ? `· Cl. ${r.classe}` : ''}
                      </div>
                    </div>
                    <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${conformiteBadge(r.statutConformite)}`}>
                      {r.statutConformite}
                    </span>
                  </div>

                  <div className="text-[11px] text-[#5E4D44] truncate">
                    {r.chef} · {r.cdr} · {r.repr}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#2C221E]/15 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-[#2C221E] text-[#FDFBF8] font-mono font-bold">
                        {r.nbVisites} vis.
                      </span>
                      {r.nbVisites > 0 && (
                        <span className="font-bold">
                          <span className="text-[#1C4026]">✅ {r.nbSurSite}</span> /{' '}
                          <span className="text-[#6B1F1B]">❌ {r.nbHorsZone}</span> ({r.tauxConformite}%)
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-bold text-[#231B16]">{fmt(r.ca26)} TND</span>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          /* Vue Tableau */
          <div className="overflow-x-auto rounded-2xl border-[1.5px] border-[#2C221E]">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#2C221E] text-[#FDFBF8]">
                <tr>
                  <th onClick={() => handleSort('nom')} className="py-3 px-3 font-bold cursor-pointer hover:text-[#E7C6B1] whitespace-nowrap">
                    Client (Base Clients) {sortBy === 'nom' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Zone · Représentant</th>
                  <th onClick={() => handleSort('nbVisites')} className="py-3 px-3 text-center font-bold cursor-pointer hover:text-[#E7C6B1] whitespace-nowrap">
                    Nb Visites {sortBy === 'nbVisites' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th onClick={() => handleSort('taux')} className="py-3 px-3 font-bold cursor-pointer hover:text-[#E7C6B1] whitespace-nowrap">
                    Conformité GPS {sortBy === 'taux' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="py-3 px-3 font-bold whitespace-nowrap">Statut Conformité</th>
                  <th onClick={() => handleSort('derniereVisite')} className="py-3 px-3 font-bold cursor-pointer hover:text-[#E7C6B1] whitespace-nowrap">
                    Dernière visite &amp; Visiteur(s) {sortBy === 'derniereVisite' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th onClick={() => handleSort('ca26')} className="py-3 px-3 text-right font-bold cursor-pointer hover:text-[#E7C6B1] whitespace-nowrap">
                    CA 2026 / Frigos {sortBy === 'ca26' ? (sortDir === 'desc' ? '↓' : '↑') : ''}
                  </th>
                  <th className="py-3 px-3 text-center font-bold">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2C221E]/15 bg-[#FDFBF8]">
                {paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-[#6E5A4F] font-semibold">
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
                      className="hover:bg-[#F3E7DC]/70 transition cursor-pointer"
                    >
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <div className="font-extrabold text-[#231B16] truncate" title={r.nom}>
                          {r.nom}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="font-mono text-[10px] font-bold px-1.5 rounded bg-[#EFE1D2] border border-[#2C221E]/70">
                            #{r.code}
                          </span>
                          <span className={`text-[10px] font-bold px-1.5 rounded border border-[#2C221E]/70 ${
                            r.statutClient.toLowerCase() === 'actif' ? 'bg-[#DCE8DC] text-[#1C4026]' : 'bg-[#EBE2D9] text-[#4C3F37]'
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
                          className={`inline-flex items-center justify-center min-w-[36px] px-2.5 py-1 rounded-xl font-mono text-xs font-black border border-[#2C221E] ${
                            r.nbVisites > 0 ? 'bg-[#EFE1D2] text-[#231B16]' : 'bg-[#EBE2D9] text-[#6E5A4F]'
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
                              <span className="text-[#1C4026]">✅ {r.nbSurSite}</span>
                              <span className="text-[#6B1F1B]">❌ {r.nbHorsZone}</span>
                              <span className="font-mono text-[#231B16]">{r.tauxConformite}%</span>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#EBE2D9] border border-[#2C221E] overflow-hidden flex">
                              <div style={{ width: `${r.tauxConformite || 0}%` }} className="bg-[#4B7A5A] h-full" />
                              <div style={{ width: `${pct(r.nbHorsZone, r.nbVisites)}%` }} className="bg-[#B85046] h-full" />
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${conformiteBadge(r.statutConformite)}`}>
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
                            <div className="text-[11px] text-[#5E4D44] truncate" title={r.visiteursSummary.map((v) => `${v.nom} (${v.total})`).join(', ')}>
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#EFE1D2] hover:bg-[#2C221E] hover:text-[#FDFBF8] border border-[#2C221E] transition cursor-pointer"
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
            <span className="font-bold text-[#5E4D44]">
              Affichage {fmt(startIdx + 1)}–{fmt(Math.min(startIdx + pageSize, sortedRows.length))} sur {fmt(sortedRows.length)} clients
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage(1)}
                className="p-1.5 rounded-lg bg-[#EFE1D2] border border-[#2C221E] disabled:opacity-40 cursor-pointer"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg bg-[#EFE1D2] border border-[#2C221E] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1 rounded-lg bg-[#2C221E] text-[#FDFBF8] font-bold">
                Page {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg bg-[#EFE1D2] border border-[#2C221E] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={safePage === totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="p-1.5 rounded-lg bg-[#EFE1D2] border border-[#2C221E] disabled:opacity-40 cursor-pointer"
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
            className="bg-[#FAF4ED] border-2 border-[#2C221E] rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#2C221E] text-[#FDFBF8] flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#EFE1D2] text-[#231B16]">
                    Code #{selectedClient.code}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#4B7A5A] text-white">
                    {selectedClient.statutClient}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border border-[#FDFBF8]/40 ${conformiteBadge(selectedClient.statutConformite)}`}>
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
                className="p-1.5 rounded-xl bg-[#FDFBF8]/15 hover:bg-[#FDFBF8]/25 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">Total Visites</div>
                  <div className="text-xl font-black text-[#231B16] mt-0.5">{selectedClient.nbVisites}</div>
                  <div className="text-[11px] text-[#5E4D44]">
                    {selectedClient.nbSurSite} ✅ / {selectedClient.nbHorsZone} ❌
                  </div>
                </div>
                <div className="rounded-2xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">Conformité GPS</div>
                  <div className="text-xl font-black text-[#231B16] mt-0.5">
                    {selectedClient.tauxConformite != null ? `${selectedClient.tauxConformite}%` : '—'}
                  </div>
                  <div className="text-[11px] text-[#5E4D44]">
                    {selectedClient.nbSansGps} sans coord. (0,0)
                  </div>
                </div>
                <div className="rounded-2xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">CA 2026 / 2025</div>
                  <div className="text-base font-black text-[#231B16] mt-0.5">{fmt(selectedClient.ca26)} TND</div>
                  <div className="text-[11px] text-[#5E4D44]">2025 : {fmt(selectedClient.ca25)} TND</div>
                </div>
                <div className="rounded-2xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] p-3">
                  <div className="text-[10px] font-bold text-[#6E5A4F] uppercase">GPS Client Officiel</div>
                  {selectedClient.clientLat && selectedClient.clientLng ? (
                    <a
                      href={`https://www.google.com/maps?q=${selectedClient.clientLat},${selectedClient.clientLng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 mt-1 font-bold text-[#1C4026] underline"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Voir sur Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <div className="text-[11px] text-[#6B1F1B] font-bold mt-1">GPS Base manquant</div>
                  )}
                  <div className="text-[10px] text-[#6E5A4F] mt-0.5">
                    Routing: {selectedClient.routing} · {selectedClient.nbrFrz} frigo(s)
                  </div>
                </div>
              </div>

              {selectedClient.visiteursSummary.length > 0 && (
                <div className="rounded-2xl bg-[#EFE1D2] border-[1.5px] border-[#2C221E] p-3">
                  <div className="font-extrabold text-[#231B16] mb-2">Répartition par Visiteur</div>
                  <div className="flex flex-wrap gap-2">
                    {selectedClient.visiteursSummary.map((vs) => (
                      <div
                        key={vs.email}
                        className="px-3 py-1.5 rounded-xl bg-[#FDFBF8] border border-[#2C221E] flex items-center gap-2"
                      >
                        <span className="font-bold text-[#231B16]">{vs.nom}</span>
                        <span className="font-mono font-black px-1.5 rounded bg-[#EFE1D2] border border-[#2C221E]">
                          {vs.total}
                        </span>
                        <span className="text-[#1C4026] font-bold">✅ {vs.surSite}</span>
                        <span className="text-[#6B1F1B] font-bold">❌ {vs.horsZone}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-extrabold text-[#231B16] text-sm mb-2">
                  Historique détaillé des visites ({selectedClient.visites.length})
                </h4>
                {selectedClient.visites.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl bg-[#FDFBF8] border-[1.5px] border-[#2C221E] text-[#6E5A4F] font-semibold">
                    Ce client n&apos;a aucune visite enregistrée sur la période sélectionnée.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border-[1.5px] border-[#2C221E]">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-[#2C221E] text-[#FDFBF8]">
                        <tr>
                          <th className="py-2.5 px-3 font-bold">Date</th>
                          <th className="py-2.5 px-3 font-bold">ID Visite</th>
                          <th className="py-2.5 px-3 font-bold">Visiteur</th>
                          <th className="py-2.5 px-3 font-bold">Statut GPS</th>
                          <th className="py-2.5 px-3 font-bold">Position Pointage</th>
                          <th className="py-2.5 px-3 text-right font-bold">Écart vs Client</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2C221E]/15 bg-[#FDFBF8]">
                        {selectedClient.visites.map((v) => {
                          const dist =
                            v.hasCoords && v.lat != null && v.lng != null && selectedClient.clientLat && selectedClient.clientLng
                              ? haversineMeters(selectedClient.clientLat, selectedClient.clientLng, v.lat, v.lng)
                              : null;
                          return (
                            <tr key={v.id} className="hover:bg-[#F3E7DC]">
                              <td className="py-2 px-3 font-bold text-[#231B16] whitespace-nowrap">{frDate(v.date)}</td>
                              <td className="py-2 px-3 font-mono text-[11px] text-[#5E4D44]">{v.id}</td>
                              <td className="py-2 px-3">
                                <div className="font-bold text-[#231B16]">{resolveVisitorDisplayName(v.visiteurEmail, v.visiteurNom)}</div>
                                <div className="text-[10px] text-[#6E5A4F]">{v.visiteurEmail || '—'}</div>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border border-[#2C221E] ${
                                    v.statutGps === 'Sur site'
                                      ? 'bg-[#DCE8DC] text-[#1C4026]'
                                      : v.statutGps === 'Hors zone'
                                      ? 'bg-[#F2D5CF] text-[#6B1F1B]'
                                      : 'bg-[#EBE2D9] text-[#4C3F37]'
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
                                    className="inline-flex items-center gap-1 text-[#1C4026] font-bold underline"
                                  >
                                    <span>{v.positionRaw}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                ) : (
                                  <span className="text-[#6B1F1B]">{v.positionRaw || '—'}</span>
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
