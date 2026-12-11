import React, { useState, useEffect, useRef, useMemo } from 'react';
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
import { TaskItem } from '../types/task';
import {
  AlertTriangle,
  MapPin,
  Eye,
  Calendar,
  User,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  LayoutGrid,
  Table,
  CheckCircle2,
  Clock,
  TrendingUp,
  Loader2,
  RefreshCw
} from 'lucide-react';
import { findCdzBudget } from '../data/cdzData';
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

interface OverviewTabProps {
  tasks: TaskItem[];
  allTasksCount: number;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onConsultTask: (task: TaskItem) => void;
}

const COL = {
  ok: '#2E9E6B',
  wait: '#E0A526',
  late: '#D6455D'
};

const MAX_OVERVIEW_MARKERS = 1000;

export const OverviewTab: React.FC<OverviewTabProps> = ({
  tasks,
  allTasksCount,
  isLoading = false,
  error = null,
  onRetry,
  onConsultTask
}) => {
  const [tableViewMode, setTableViewMode] = useState<'cards' | 'table'>('cards');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);

  // Remise à la page 1 si la liste filtrée change
  useEffect(() => {
    setCurrentPage(1);
  }, [tasks]);

  // Chart refs
  const chartChefRef = useRef<HTMLCanvasElement | null>(null);
  const chartTitreRef = useRef<HTMLCanvasElement | null>(null);
  const chartEtatRef = useRef<HTMLCanvasElement | null>(null);

  const chartChefInstance = useRef<ChartJS | null>(null);
  const chartTitreInstance = useRef<ChartJS | null>(null);
  const chartEtatInstance = useRef<ChartJS | null>(null);

  // Map ref
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const layerGroup = useRef<L.LayerGroup | null>(null);

  // Derived counts calculés de manière mémoïsée pour éviter les lags
  const { done, late, wait, avg, ecLength, nonMatch } = useMemo(() => {
    let d = 0;
    let l = 0;
    let w = 0;
    let sumEc = 0;
    let countEc = 0;
    let nm = 0;

    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      if (t.done) d++;
      else if (t.late) l++;
      else w++;

      if (t.ecart != null) {
        sumEc += t.ecart;
        countEc++;
      }
      if (!t.trouve) nm++;
    }

    const average = countEc ? (sumEc / countEc).toFixed(1) : '–';
    return {
      done: d,
      late: l,
      wait: w,
      avg: average,
      ecLength: countEc,
      nonMatch: nm
    };
  }, [tasks]);

  // Clients uniques géolocalisés (source unique pour compteur et carte)
  const locatedClients = useMemo(() => {
    const byClient: Record<string, { t: TaskItem; done: number; wait: number; late: number; titres: string[] }> = {};
    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];
      const la = t.lat;
      const lo = t.lng;
      if (!la || !lo || la === 0 || lo === 0 || Math.abs(la) > 90 || Math.abs(lo) > 180) continue;
      if (!byClient[t.code]) {
        byClient[t.code] = { t, done: 0, wait: 0, late: 0, titres: [] };
      }
      if (t.done) byClient[t.code].done++;
      else if (t.late) byClient[t.code].late++;
      else byClient[t.code].wait++;
      if (byClient[t.code].titres.length < 4) {
        byClient[t.code].titres.push(`${t.titre} — ${t.etat}`);
      }
    }
    return Object.values(byClient);
  }, [tasks]);

  const mapLocatedCount = locatedClients.length;
  const isMapTruncated = mapLocatedCount > MAX_OVERVIEW_MARKERS;

  // Agrégations mémoïsées
  const { byChef, byTitre, mat, realFiltered, titres } = useMemo(() => {
    const chefMap: Record<string, { k: string; total: number; done: number; wait: number; late: number; ca: number; ecart: number[] }> = {};
    const titreMap: Record<string, { k: string; total: number; done: number; wait: number; late: number; ca: number; ecart: number[] }> = {};
    const matrix: Record<string, Record<string, [number, number]>> = {};
    const realMap: Record<string, { k: string; total: number; ecart: number[] }> = {};

    for (let i = 0; i < tasks.length; i++) {
      const t = tasks[i];

      // Par Chef
      const kChef = t.chef || '— Non rattaché —';
      if (!chefMap[kChef]) chefMap[kChef] = { k: kChef, total: 0, done: 0, wait: 0, late: 0, ca: 0, ecart: [] };
      chefMap[kChef].total++;
      if (t.done) chefMap[kChef].done++;
      else if (t.late) chefMap[kChef].late++;
      else chefMap[kChef].wait++;
      chefMap[kChef].ca += t.ca26 || 0;
      if (t.ecart != null) chefMap[kChef].ecart.push(t.ecart);

      // Par Titre
      const kTitre = t.titre || '—';
      if (!titreMap[kTitre]) titreMap[kTitre] = { k: kTitre, total: 0, done: 0, wait: 0, late: 0, ca: 0, ecart: [] };
      titreMap[kTitre].total++;
      if (t.done) titreMap[kTitre].done++;
      else if (t.late) titreMap[kTitre].late++;
      else titreMap[kTitre].wait++;
      titreMap[kTitre].ca += t.ca26 || 0;

      // Matrice Chef x Titre
      if (!matrix[kChef]) matrix[kChef] = {};
      if (!matrix[kChef][t.titre]) matrix[kChef][t.titre] = [0, 0];
      matrix[kChef][t.titre][1]++;
      if (t.done) matrix[kChef][t.titre][0]++;

      // Par Collaborateur
      if (t.done && t.realisePar) {
        const kReal = t.realisePar.trim();
        if (kReal && kReal !== '—') {
          if (!realMap[kReal]) realMap[kReal] = { k: kReal, total: 0, ecart: [] };
          realMap[kReal].total++;
          if (t.ecart != null) realMap[kReal].ecart.push(t.ecart);
        }
      }
    }

    const sortedByChef = Object.values(chefMap).sort((a, b) => b.total - a.total);
    const sortedByTitre = Object.values(titreMap).sort((a, b) => b.total - a.total);
    const sortedReal = Object.values(realMap).sort((a, b) => b.total - a.total);
    const listTitres = sortedByTitre.map((o) => o.k);

    return {
      byChef: sortedByChef,
      byTitre: sortedByTitre,
      mat: matrix,
      realFiltered: sortedReal,
      titres: listTitres
    };
  }, [tasks]);

  // Pagination des tâches affichées (évite de rendre 9000 éléments simultanément)
  const totalPages = Math.ceil(tasks.length / pageSize) || 1;
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedTasks = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return tasks.slice(start, start + pageSize);
  }, [tasks, safePage, pageSize]);

  // Chart rendering effect (mise à jour incrémentale sans détruire les instances existantes)
  useEffect(() => {
    const chefLabels = byChef.map((o) => o.k);
    const chefDatasets = [
      { label: 'Terminées', data: byChef.map((o) => o.done), backgroundColor: COL.ok },
      { label: 'En attente', data: byChef.map((o) => o.wait), backgroundColor: COL.wait },
      { label: 'En retard', data: byChef.map((o) => o.late), backgroundColor: COL.late }
    ];

    if (chartChefRef.current) {
      if (chartChefInstance.current && chartChefInstance.current.canvas === chartChefRef.current) {
        chartChefInstance.current.data.labels = chefLabels;
        chartChefInstance.current.data.datasets = chefDatasets;
        chartChefInstance.current.update('none');
      } else {
        chartChefInstance.current?.destroy();
        chartChefInstance.current = new ChartJS(chartChefRef.current, {
          type: 'bar',
          data: { labels: chefLabels, datasets: chefDatasets },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 250 },
            scales: { x: { stacked: true }, y: { stacked: true } },
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
          }
        });
      }
    }

    const titreLabels = byTitre.map((o) => o.k);
    const titreDatasets = [
      { label: 'Terminées', data: byTitre.map((o) => o.done), backgroundColor: COL.ok },
      { label: 'En attente', data: byTitre.map((o) => o.wait), backgroundColor: COL.wait },
      { label: 'En retard', data: byTitre.map((o) => o.late), backgroundColor: COL.late }
    ];

    if (chartTitreRef.current) {
      if (chartTitreInstance.current && chartTitreInstance.current.canvas === chartTitreRef.current) {
        chartTitreInstance.current.data.labels = titreLabels;
        chartTitreInstance.current.data.datasets = titreDatasets;
        chartTitreInstance.current.update('none');
      } else {
        chartTitreInstance.current?.destroy();
        chartTitreInstance.current = new ChartJS(chartTitreRef.current, {
          type: 'bar',
          data: { labels: titreLabels, datasets: titreDatasets },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 250 },
            scales: { x: { stacked: true }, y: { stacked: true } },
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
          }
        });
      }
    }

    if (chartEtatRef.current) {
      if (chartEtatInstance.current && chartEtatInstance.current.canvas === chartEtatRef.current) {
        chartEtatInstance.current.data.datasets[0].data = [done, wait, late];
        chartEtatInstance.current.update('none');
      } else {
        chartEtatInstance.current?.destroy();
        chartEtatInstance.current = new ChartJS(chartEtatRef.current, {
          type: 'doughnut',
          data: {
            labels: ['Terminées', 'En attente', 'En retard'],
            datasets: [
              {
                data: [done, wait, late],
                backgroundColor: [COL.ok, COL.wait, COL.late]
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: 250 },
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
          }
        });
      }
    }
  }, [byChef, byTitre, done, wait, late]);

  // Cleanup Chart.js instances on unmount
  useEffect(() => {
    return () => {
      chartChefInstance.current?.destroy();
      chartChefInstance.current = null;
      chartTitreInstance.current?.destroy();
      chartTitreInstance.current = null;
      chartEtatInstance.current?.destroy();
      chartEtatInstance.current = null;
    };
  }, []);

  // Leaflet map update effect (limité à MAX_OVERVIEW_MARKERS avec indicateur visuel)
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstance.current) {
      const map = L.map(mapContainerRef.current, { preferCanvas: true }).setView([34.5, 9.5], 6.5);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        attribution: '© OpenStreetMap'
      }).addTo(map);

      layerGroup.current = L.layerGroup().addTo(map);
      mapInstance.current = map;
    }

    if (layerGroup.current && mapInstance.current) {
      layerGroup.current.clearLayers();

      const clientList = locatedClients.slice(0, MAX_OVERVIEW_MARKERS);
      const pts: [number, number][] = [];

      clientList.forEach((c) => {
        const la = c.t.lat;
        const lo = c.t.lng;
        if (!la || !lo || Math.abs(la) > 90 || Math.abs(lo) > 180) return;

        const col = c.late ? COL.late : c.wait ? COL.wait : COL.ok;
        const html = `
          <div style="font-family: inherit; font-size: 12px; line-height: 1.4;">
            <b style="font-size: 13px; color: #14213D;">${escapeHtml(c.t.clientNom || c.t.code)}</b><br>
            <span style="color: #64748B;">Code : </span><b>${escapeHtml(c.t.code)}</b><br>
            <span style="color: #64748B;">Chef de zone : </span><b>${escapeHtml(c.t.chef || '—')}</b><br>
            <span style="color: #64748B;">CA 2026 : </span><b>${escapeHtml(fmt(c.t.ca26 || 0))} DT</b>
            <hr style="margin: 6px 0; border: 0; border-top: 1px solid #E2E8F0;">
            ${c.titres.map((ti) => `<div style="font-size: 11px;">• ${escapeHtml(ti)}</div>`).join('')}
          </div>
        `;

        const marker = L.circleMarker([la, lo], {
          radius: 7,
          color: '#ffffff',
          weight: 2,
          fillColor: col,
          fillOpacity: 0.95
        }).bindPopup(html);

        layerGroup.current?.addLayer(marker);
        pts.push([la, lo]);
      });

      const tnPts = pts.filter(([la, lo]) => la >= 29 && la <= 39 && lo >= 6 && lo <= 13);
      const fitPts = tnPts.length ? tnPts : pts;
      if (fitPts.length) {
        mapInstance.current.fitBounds(fitPts, { padding: [30, 30], maxZoom: 12 });
      }

      const timer = window.setTimeout(() => mapInstance.current?.invalidateSize(), 150);
      const containerEl = mapContainerRef.current;
      let resizeObs: ResizeObserver | null = null;
      if (containerEl && typeof ResizeObserver !== 'undefined') {
        resizeObs = new ResizeObserver(() => {
          mapInstance.current?.invalidateSize();
        });
        resizeObs.observe(containerEl);
      }
      return () => {
        window.clearTimeout(timer);
        resizeObs?.disconnect();
      };
    }
  }, [locatedClients]);

  // Cleanup Leaflet map on unmount
  useEffect(() => {
    return () => {
      mapInstance.current?.remove();
      mapInstance.current = null;
      layerGroup.current = null;
    };
  }, []);

  return (
    <div className="space-y-4">
      {/* État chargement initial / erreur synchronisation */}
      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-900 shadow-xs"
        >
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Impossible de charger les tâches</div>
              <p className="text-rose-700 mt-0.5">{error}</p>
            </div>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Réessayer</span>
            </button>
          )}
        </div>
      )}

      {allTasksCount === 0 && isLoading && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col items-center justify-center text-center gap-3 shadow-xs">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <div>
            <div className="text-sm font-bold text-slate-900">Synchronisation des tâches en cours...</div>
            <p className="text-xs text-slate-500 mt-1">
              Chargement de vos données commerciales et clients Vilavi.
            </p>
          </div>
        </div>
      )}

      {/* Non-match warning */}
      {nonMatch > 0 && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-2.5 rounded-xl text-xs flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>{nonMatch} tâche(s)</strong> dont le Code_Client est introuvable dans la base client (classées « — Non rattaché — »).
            </span>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <div className="rounded-2xl p-3.5 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Tâches</span>
            <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <LayoutGrid className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-slate-900 mt-2 tabular-nums">{fmt(tasks.length)}</b>
          <span className="text-[11px] text-slate-400 mt-0.5">Périmètre filtré</span>
        </div>

        <div className="rounded-2xl p-3.5 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Terminées</span>
            <span className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-emerald-700 mt-2 tabular-nums">{fmt(done)}</b>
          <span className="text-[11px] text-slate-400 mt-0.5">Clôturées</span>
        </div>

        <div className="rounded-2xl p-3.5 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">En attente</span>
            <span className="w-6 h-6 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-amber-700 mt-2 tabular-nums">{fmt(wait)}</b>
          <span className="text-[11px] text-slate-400 mt-0.5">À traiter</span>
        </div>

        <div className="rounded-2xl p-3.5 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">En retard</span>
            <span className="w-6 h-6 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-rose-600 mt-2 tabular-nums">{fmt(late)}</b>
          <span className="text-[11px] text-slate-400 mt-0.5">Échéance dépassée</span>
        </div>

        <div className="rounded-2xl p-3.5 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Taux réalisation</span>
            <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-blue-700 mt-2 tabular-nums">{pct(done, tasks.length)}%</b>
          <span className="text-[11px] text-slate-400 mt-0.5">Sur total filtré</span>
        </div>

        <div className="rounded-2xl p-3.5 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Écart moyen</span>
            <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
              <Calendar className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-slate-900 mt-2 tabular-nums">{avg}{ecLength ? ' j' : ''}</b>
          <span className="text-[11px] text-slate-400 mt-0.5">Délai vs échéance</span>
        </div>
      </div>

      {/* Row 1: Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Avancement par chef de zone</h2>
          <div className="h-[280px]">
            <canvas ref={chartChefRef}></canvas>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Avancement par type de tâche</h2>
          <div className="h-[280px]">
            <canvas ref={chartTitreRef}></canvas>
          </div>
        </div>
      </div>

      {/* Row 2: Synthèse par chef & Répartition */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm overflow-x-auto">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Synthèse par chef de zone</h2>
          <div className="overflow-x-auto max-h-[300px]">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50 sticky top-0">
                  <th className="py-2 px-2.5 font-semibold">Chef de zone</th>
                  <th className="py-2 px-2 text-right font-semibold">Total</th>
                  <th className="py-2 px-2 text-right font-semibold text-emerald-700">Terminées</th>
                  <th className="py-2 px-2 text-right font-semibold text-amber-700">En attente</th>
                  <th className="py-2 px-2 text-right font-semibold text-rose-700">En retard</th>
                  <th className="py-2 px-3 font-semibold">Taux</th>
                  <th className="py-2 px-2.5 text-right font-semibold">CA 2026</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {byChef.map((o) => {
                  const p = pct(o.done, o.total);
                  const cdz = findCdzBudget(o.k);
                  return (
                    <tr key={o.k} className="hover:bg-slate-50/70">
                      <td className="py-2 px-2.5 font-medium text-slate-900">
                        <div className="whitespace-nowrap">{o.k}</div>
                        {cdz && (
                          <div className="text-[10px] text-slate-400 font-normal flex items-center gap-1 mt-0.5">
                            <MapPin className="w-2.5 h-2.5 shrink-0" />
                            <span>{cdz.zone.split('-')[0].trim()}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-mono">{o.total}</td>
                      <td className="py-2 px-2 text-right font-mono text-emerald-700">{o.done}</td>
                      <td className="py-2 px-2 text-right font-mono text-amber-700">{o.wait}</td>
                      <td className="py-2 px-2 text-right font-mono text-rose-700">{o.late}</td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${p}%` }} />
                          </div>
                          <span className="font-mono text-[11px] text-slate-600">{p}%</span>
                        </div>
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono text-slate-800">{fmt(o.ca)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex flex-col">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Répartition par état</h2>
          <div className="h-[280px] flex-1">
            <canvas ref={chartEtatRef}></canvas>
          </div>
        </div>
      </div>

      {/* Carte des clients */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
            <MapPin className="w-4 h-4 text-blue-600" />
            <span>Carte des clients</span>
            <span className="text-xs font-normal text-slate-500">
              ({fmt(mapLocatedCount)} client{mapLocatedCount > 1 ? 's' : ''} géolocalisé{mapLocatedCount > 1 ? 's' : ''})
            </span>
          </h2>
          {isMapTruncated && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Affichage limité à {fmt(MAX_OVERVIEW_MARKERS)} clients sur {fmt(mapLocatedCount)}
            </span>
          )}
        </div>
        <div ref={mapContainerRef} className="h-[380px] w-full rounded-xl z-0 overflow-hidden border border-slate-200" />
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 mt-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2E9E6B]"></span>
            <span>Tâches terminées</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E0A526]"></span>
            <span>En attente</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D6455D]"></span>
            <span>Au moins une tâche en retard</span>
          </div>
        </div>
      </div>

      {/* Matrice Chef de zone x Tâche */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm overflow-x-auto">
        <h2 className="text-sm font-bold text-slate-900 mb-3">Chef de zone × tâche (terminées / total)</h2>
        <div className="overflow-x-auto max-h-[340px]">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600 bg-slate-50 sticky top-0">
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Chef de zone</th>
                {titres.map((ti) => (
                  <th key={ti} className="py-2.5 px-3 font-semibold whitespace-nowrap max-w-[200px] truncate" title={ti}>
                    {ti}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.keys(mat).sort().map((chefName) => (
                <tr key={chefName} className="hover:bg-slate-50/60">
                  <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap bg-slate-50/40">
                    {chefName}
                  </td>
                  {titres.map((ti) => {
                    const c = mat[chefName][ti];
                    if (!c) return <td key={ti} className="py-2 px-3 text-center text-slate-300">—</td>;
                    const prop = c[0] / c[1];
                    const bgAlpha = (0.12 + prop * 0.55).toFixed(2);
                    return (
                      <td key={ti} className="py-2 px-3 whitespace-nowrap">
                        <span
                          className="inline-block px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-800"
                          style={{ backgroundColor: `rgba(46, 158, 107, ${bgAlpha})` }}
                        >
                          {c[0]} / {c[1]}
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Tâches réalisées par collaborateur */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <h2 className="text-sm font-bold text-slate-900 mb-3">Tâches réalisées par collaborateur</h2>
        {realFiltered.length ? (
          <div className="overflow-x-auto max-h-[220px]">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50 sticky top-0">
                  <th className="py-2 px-3 font-semibold">Réalisé par</th>
                  <th className="py-2 px-3 text-right font-semibold">Tâches terminées</th>
                  <th className="py-2 px-3 text-right font-semibold">Écart moyen (j)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {realFiltered.map((o) => {
                  const dev = o.ecart.length ? (o.ecart.reduce((a, b) => a + b, 0) / o.ecart.length).toFixed(1) : '–';
                  return (
                    <tr key={o.k} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-medium text-slate-900">{o.k}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700">{o.total}</td>
                      <td className="py-2 px-3 text-right font-mono">{dev}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-400 py-3">Aucune tâche terminée avec un réalisateur renseigné.</p>
        )}
      </div>

      {/* Détail des tâches avec Pagination Optimisée */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Détail des tâches
            </h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
              {tasks.length.toLocaleString('fr-FR')} résultat{tasks.length > 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Taille de page */}
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <span>Afficher :</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-700 font-semibold focus:outline-none focus:border-blue-500"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={200}>200</option>
              </select>
            </div>

            {/* Toggle Cartes / Tableau sur mobile & tablette */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs md:hidden">
              <button
                type="button"
                onClick={() => setTableViewMode('cards')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  tableViewMode === 'cards'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                <span>Cartes</span>
              </button>
              <button
                type="button"
                onClick={() => setTableViewMode('table')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  tableViewMode === 'table'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table className="w-3 h-3" />
                <span>Tableau</span>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile View: Cards */}
        <div className={`${tableViewMode === 'cards' ? 'block md:hidden' : 'hidden'} space-y-2.5 max-h-[540px] overflow-y-auto pr-0.5`}>
          {paginatedTasks.length === 0 ? (
            <div className="py-8 text-center text-slate-400 text-xs bg-slate-50 rounded-xl">
              Aucune tâche ne correspond à vos filtres.
            </div>
          ) : (
            paginatedTasks.map((t) => (
              <div
                key={t.id}
                onClick={() => onConsultTask(t)}
                className="bg-slate-50/80 hover:bg-blue-50/60 active:bg-blue-100/50 border border-slate-200 rounded-2xl p-3.5 transition cursor-pointer shadow-xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-slate-900 truncate">
                      {t.clientNom || 'Client non rattaché'}
                    </h4>
                    <span className="text-[10px] font-mono text-slate-500">
                      Code: {t.code} · ID #{t.id}
                    </span>
                  </div>
                  <span
                    className={`shrink-0 inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white shadow-xs ${
                      t.etat === 'Terminée'
                        ? 'bg-[#2E9E6B]'
                        : t.etat === 'En retard'
                        ? 'bg-[#D6455D]'
                        : 'bg-[#B45309]'
                    }`}
                  >
                    {t.etat}
                  </span>
                </div>

                <p className="text-xs font-semibold text-slate-800 line-clamp-2 leading-relaxed">
                  {t.titre}
                </p>

                <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px] text-slate-500 flex-wrap gap-1">
                  <div className="flex items-center gap-3">
                    {t.chef && (
                      <span className="flex items-center gap-1 text-slate-700 font-medium">
                        <User className="w-3 h-3 text-slate-400 shrink-0" />
                        <span className="truncate max-w-[120px]">{t.chef}</span>
                      </span>
                    )}
                    {t.echeance && (
                      <span className="flex items-center gap-1 text-slate-600">
                        <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{frDate(t.echeance)}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-blue-600 font-bold">
                    <span>Fiche</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop View & Mobile Table */}
        <div className={`${tableViewMode === 'table' ? 'block' : 'hidden md:block'} overflow-x-auto max-h-[480px]`}>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 bg-slate-50 sticky top-0 z-10">
                <th className="py-2.5 px-2.5 font-semibold text-center">Fiche</th>
                <th className="py-2.5 px-2.5 font-semibold">ID</th>
                <th className="py-2.5 px-2.5 font-semibold">Code</th>
                <th className="py-2.5 px-3 font-semibold">Client</th>
                <th className="py-2.5 px-2.5 font-semibold">Chef de zone</th>
                <th className="py-2.5 px-2.5 font-semibold">Superviseur</th>
                <th className="py-2.5 px-2.5 font-semibold">Délégation</th>
                <th className="py-2.5 px-2.5 font-semibold">Représentant</th>
                <th className="py-2.5 px-3 font-semibold">Tâche</th>
                <th className="py-2.5 px-2.5 font-semibold">Échéance</th>
                <th className="py-2.5 px-2.5 font-semibold">État</th>
                <th className="py-2.5 px-2.5 font-semibold">Réalisée le</th>
                <th className="py-2.5 px-2.5 font-semibold">Par</th>
                <th className="py-2.5 px-2.5 font-semibold">Demandeur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {paginatedTasks.map((t) => (
                <tr
                  key={t.id}
                  onClick={() => onConsultTask(t)}
                  title="Cliquer pour consulter la fiche de la tâche"
                  className="hover:bg-blue-50/60 cursor-pointer transition"
                >
                  <td className="py-2 px-2.5 whitespace-nowrap text-center" onClick={(e) => { e.stopPropagation(); onConsultTask(t); }}>
                    <button
                      type="button"
                      onClick={() => onConsultTask(t)}
                      title="Consulter la fiche détaillée"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-600" />
                      <span>Consulter</span>
                    </button>
                  </td>
                  <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">{t.id}</td>
                  <td className="py-2 px-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">{t.code}</td>
                  <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">{t.clientNom || '— Non rattaché —'}</td>
                  <td className="py-2 px-2.5 whitespace-nowrap">{t.chef || '—'}</td>
                  <td className="py-2 px-2.5 whitespace-nowrap text-slate-700">{t.superviseur || '—'}</td>
                  <td className="py-2 px-2.5 whitespace-nowrap">{t.cdr || '—'}</td>
                  <td className="py-2 px-2.5 whitespace-nowrap">{t.repr || '—'}</td>
                  <td className="py-2 px-3 max-w-[240px] truncate font-medium text-slate-800" title={t.titre}>
                    {t.titre}
                  </td>
                  <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">{frDate(t.echeance)}</td>
                  <td className="py-2 px-2.5 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold text-white ${
                        t.etat === 'Terminée'
                          ? 'bg-[#2E9E6B]'
                          : t.etat === 'En retard'
                          ? 'bg-[#D6455D]'
                          : 'bg-[#B45309]'
                      }`}
                    >
                      {t.etat}
                    </span>
                  </td>
                  <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">{frDate(t.dateReal) || '—'}</td>
                  <td className="py-2 px-2.5 whitespace-nowrap">{t.realisePar || '—'}</td>
                  <td className="py-2 px-2.5 whitespace-nowrap text-slate-500">{t.demandeur || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Barre de pagination fluide */}
        {totalPages > 1 && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="text-slate-500 font-medium">
              Page <strong>{safePage}</strong> sur <strong>{totalPages}</strong> ({((safePage - 1) * pageSize) + 1} à {Math.min(safePage * pageSize, tasks.length)} sur {tasks.length.toLocaleString('fr-FR')})
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={safePage === 1}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
                title="Première page"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Précédent</span>
              </button>

              <span className="px-3 py-1 font-mono font-bold text-blue-700 bg-blue-50 rounded-lg border border-blue-200">
                {safePage} / {totalPages}
              </span>

              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage >= totalPages}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
              >
                <span>Suivant</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage(totalPages)}
                disabled={safePage >= totalPages}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
                title="Dernière page"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
