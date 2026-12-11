import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Chart as ChartJS,
  DoughnutController,
  ArcElement,
  Tooltip,
  Legend
} from 'chart.js';
import L from 'leaflet';
import { FrigoData, FrigoFilters, FrigoItem } from '../types/task';
import { FrigoModal } from './FrigoModal';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MapPin,
  RotateCcw,
  Snowflake,
  Users,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw
} from 'lucide-react';
import { escapeHtml, filterFrigos, fmt, frDate } from '../utils/helpers';

ChartJS.register(DoughnutController, ArcElement, Tooltip, Legend);

interface FrigosTabProps {
  frigoData: FrigoData;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  zSerial: string;
  zStatuts?: string[];
  zAnnees?: string[];
  zContrats?: string[];
  zReps?: string[];
  zSups?: string[];
  zChefs?: string[];
  zRisques?: string[];
  zActions?: string[];
  onResetFilters?: () => void;
}

const PALETTE_F = ['#2557D6', '#2E9E6B', '#E0A526', '#D6455D', '#0E7C9B', '#4338CA', '#8B5CF6', '#64748B'];
const MAX_FRIGOS_MARKERS = 1500;

export const FrigosTab: React.FC<FrigosTabProps> = ({
  frigoData,
  isLoading = false,
  error = null,
  onRetry,
  zSerial,
  zStatuts = [],
  zAnnees = [],
  zContrats = [],
  zReps = [],
  zSups = [],
  zChefs = [],
  zRisques = [],
  zActions = [],
  onResetFilters
}) => {
  const [selectedFrigo, setSelectedFrigo] = useState<FrigoItem | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);

  const chartStatutRef = useRef<HTMLCanvasElement | null>(null);
  const chartRisqueRef = useRef<HTMLCanvasElement | null>(null);
  const chartStatutInstance = useRef<ChartJS | null>(null);
  const chartRisqueInstance = useRef<ChartJS | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<L.Map | null>(null);
  const layerGroup = useRef<L.LayerGroup | null>(null);

  const filters: FrigoFilters = useMemo(
    () => ({
      zSerial,
      zStatuts,
      zAnnees,
      zContrats,
      zReps,
      zSups,
      zChefs,
      zRisques,
      zActions
    }),
    [zSerial, zStatuts, zAnnees, zContrats, zReps, zSups, zChefs, zRisques, zActions]
  );

  const filteredFrigos = useMemo(
    () => filterFrigos(frigoData.frigos, filters),
    [frigoData.frigos, filters]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [filteredFrigos]);

  const { distinctClients, scannes, statutStats, risqueStats, locatedFrigos, locatedCount } = useMemo(() => {
    const clientSet = new Set<string>();
    let scanCount = 0;
    const statutMap: Record<string, number> = {};
    const risqueMap: Record<string, number> = {};
    const located: FrigoItem[] = [];

    for (let i = 0; i < filteredFrigos.length; i++) {
      const f = filteredFrigos[i];
      if (f.codeClient) clientSet.add(f.codeClient);

      const num = parseFloat(String(f.nbScan).replace(',', '.')) || 0;
      if (num > 0) scanCount++;

      const st = f.statutFrz || '(vide)';
      statutMap[st] = (statutMap[st] || 0) + 1;

      const rk = f.risque || '(vide)';
      risqueMap[rk] = (risqueMap[rk] || 0) + 1;

      if (f.lat && f.lng && Math.abs(f.lat) <= 90 && Math.abs(f.lng) <= 180) {
        located.push(f);
      }
    }

    const buildStats = (m: Record<string, number>) => {
      const labels = Object.keys(m).sort((a, b) => m[b] - m[a]);
      const data = labels.map((l) => m[l]);
      const colors = labels.map((_, idx) => PALETTE_F[idx % PALETTE_F.length]);
      return { labels, data, colors };
    };

    return {
      distinctClients: clientSet.size,
      scannes: scanCount,
      statutStats: buildStats(statutMap),
      risqueStats: buildStats(risqueMap),
      locatedFrigos: located,
      locatedCount: located.length
    };
  }, [filteredFrigos]);

  const isMapTruncated = locatedCount > MAX_FRIGOS_MARKERS;

  const totalPages = Math.max(1, Math.ceil(filteredFrigos.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize;

  const paginatedFrigos = useMemo(
    () => filteredFrigos.slice(startIdx, startIdx + pageSize),
    [filteredFrigos, startIdx, pageSize]
  );

  // Chart rendering effect (mise à jour incrémentale)
  useEffect(() => {
    if (chartStatutRef.current) {
      if (chartStatutInstance.current && chartStatutInstance.current.canvas === chartStatutRef.current) {
        chartStatutInstance.current.data.labels = statutStats.labels;
        chartStatutInstance.current.data.datasets[0].data = statutStats.data;
        chartStatutInstance.current.data.datasets[0].backgroundColor = statutStats.colors;
        chartStatutInstance.current.update('none');
      } else {
        chartStatutInstance.current?.destroy();
        chartStatutInstance.current = new ChartJS(chartStatutRef.current, {
          type: 'doughnut',
          data: {
            labels: statutStats.labels,
            datasets: [
              {
                data: statutStats.data,
                backgroundColor: statutStats.colors
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
          }
        });
      }
    }

    if (chartRisqueRef.current) {
      if (chartRisqueInstance.current && chartRisqueInstance.current.canvas === chartRisqueRef.current) {
        chartRisqueInstance.current.data.labels = risqueStats.labels;
        chartRisqueInstance.current.data.datasets[0].data = risqueStats.data;
        chartRisqueInstance.current.data.datasets[0].backgroundColor = risqueStats.colors;
        chartRisqueInstance.current.update('none');
      } else {
        chartRisqueInstance.current?.destroy();
        chartRisqueInstance.current = new ChartJS(chartRisqueRef.current, {
          type: 'doughnut',
          data: {
            labels: risqueStats.labels,
            datasets: [
              {
                data: risqueStats.data,
                backgroundColor: risqueStats.colors
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
          }
        });
      }
    }
  }, [statutStats, risqueStats]);

  // Cleanup Chart.js instances on unmount
  useEffect(() => {
    return () => {
      chartStatutInstance.current?.destroy();
      chartStatutInstance.current = null;
      chartRisqueInstance.current?.destroy();
      chartRisqueInstance.current = null;
    };
  }, []);

  // Leaflet map initialization & update (preferCanvas + capped at MAX_FRIGOS_MARKERS)
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstance.current) {
      const map = L.map(mapContainerRef.current, { preferCanvas: true }).setView([34.5, 9.5], 6.5);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap'
      }).addTo(map);

      layerGroup.current = L.layerGroup().addTo(map);
      mapInstance.current = map;
    }

    if (layerGroup.current && mapInstance.current) {
      layerGroup.current.clearLayers();

      let renderPoints = locatedFrigos;
      if (locatedFrigos.length > MAX_FRIGOS_MARKERS) {
        const step = locatedFrigos.length / MAX_FRIGOS_MARKERS;
        const sampled: typeof locatedFrigos = [];
        for (let i = 0; i < MAX_FRIGOS_MARKERS; i++) {
          sampled.push(locatedFrigos[Math.floor(i * step)]);
        }
        renderPoints = sampled;
      }

      renderPoints.forEach((f) => {
        const col =
          f.risque === 'Critique'
            ? '#991B1B'
            : f.risque === 'Élevé'
            ? '#D6455D'
            : f.risque === 'Moyen'
            ? '#E0A526'
            : '#2E9E6B';

        const marker = L.circleMarker([f.lat!, f.lng!], {
          radius: 6,
          color: '#ffffff',
          weight: 1,
          fillColor: col,
          fillOpacity: 0.9
        });

        marker.bindTooltip(
          `<b>${escapeHtml(f.serial)}</b><br>${escapeHtml(f.nomClient || '')}<br>${escapeHtml(f.statutFrz || '')} · ${escapeHtml(f.risque || '')}`
        );

        marker.on('click', () => setSelectedFrigo(f));
        layerGroup.current?.addLayer(marker);
      });

      if (renderPoints.length) {
        const allCoords = renderPoints.map((f) => [f.lat!, f.lng!] as [number, number]);
        const tnCoords = allCoords.filter(([la, lo]) => la >= 29 && la <= 39 && lo >= 6 && lo <= 13);
        mapInstance.current.fitBounds(tnCoords.length ? tnCoords : allCoords, { padding: [35, 35], maxZoom: 13 });
      }

      const timer = window.setTimeout(() => mapInstance.current?.invalidateSize(), 200);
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
  }, [locatedFrigos]);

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
      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-900 shadow-xs"
        >
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Impossible de charger le parc frigos</div>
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

      {frigoData.frigos.length === 0 && isLoading && (
        <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col items-center justify-center text-center gap-3 shadow-xs">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <div>
            <div className="text-sm font-bold text-slate-900">Chargement du parc frigos en cours...</div>
            <p className="text-xs text-slate-500 mt-1">
              Récupération du parc matériel et des données de conformité.
            </p>
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl p-4 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Frigos</span>
            <span className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Snowflake className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-slate-900 mt-2 tabular-nums">
            {filteredFrigos.length.toLocaleString('fr-FR')}
          </b>
          <span className="text-[11px] text-slate-400 mt-0.5">Matériel filtré</span>
        </div>

        <div className="rounded-2xl p-4 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Clients distincts</span>
            <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-slate-900 mt-2 tabular-nums">
            {distinctClients.toLocaleString('fr-FR')}
          </b>
          <span className="text-[11px] text-slate-400 mt-0.5">Points de vente équipés</span>
        </div>

        <div className="rounded-2xl p-4 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Frigos scannés</span>
            <span className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-emerald-700 mt-2 tabular-nums">
            {scannes.toLocaleString('fr-FR')}
          </b>
          <span className="text-[11px] text-slate-400 mt-0.5">Contrôlés sur terrain</span>
        </div>

        <div className="rounded-2xl p-4 bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-medium text-slate-500">Non scannés</span>
            <span className="w-6 h-6 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <b className="block text-2xl font-bold tracking-tight text-amber-700 mt-2 tabular-nums">
            {(filteredFrigos.length - scannes).toLocaleString('fr-FR')}
          </b>
          <span className="text-[11px] text-slate-400 mt-0.5">En attente de scan</span>
        </div>
      </div>

      {/* Charts: Statut FRZ & Statut Risque */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex flex-col">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Statut FRZ</h2>
          <div className="h-[260px] flex-1">
            <canvas ref={chartStatutRef}></canvas>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex flex-col">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Statut risque</h2>
          <div className="h-[260px] flex-1">
            <canvas ref={chartRisqueRef}></canvas>
          </div>
        </div>
      </div>

      {/* Carte des frigos */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
            <MapPin className="w-4 h-4 text-blue-600" />
            <span>Carte des frigos</span>
            <span className="text-xs font-normal text-slate-500">
              ({fmt(locatedCount)} frigos localisés sur {fmt(filteredFrigos.length)})
            </span>
          </h2>
          {isMapTruncated && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              Affichage limité à {fmt(MAX_FRIGOS_MARKERS)} marqueurs sur {fmt(locatedCount)}
            </span>
          )}
        </div>
        <div ref={mapContainerRef} className="h-[400px] w-full rounded-xl z-0 overflow-hidden border border-slate-200" />
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 mt-2.5 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2E9E6B]"></span>
            <span>Faible</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E0A526]"></span>
            <span>Moyen</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D6455D]"></span>
            <span>Élevé</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#991B1B]"></span>
            <span>Critique</span>
          </div>
        </div>
      </div>

      {/* Table Frigos */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Liste des frigos</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                {fmt(filteredFrigos.length)} résultat{filteredFrigos.length > 1 ? 's' : ''}
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Cliquez sur n'importe quel frigo pour ouvrir sa fiche détaillée d'inspection.
            </p>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>Afficher :</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              aria-label="Nombre de frigos par page"
              className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-700 font-semibold focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[520px]">
          {filteredFrigos.length ? (
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50 sticky top-0 z-10">
                  <th className="py-2.5 px-3 font-semibold">N° de série</th>
                  <th className="py-2.5 px-2.5 font-semibold">Code client</th>
                  <th className="py-2.5 px-3 font-semibold">Nom client</th>
                  <th className="py-2.5 px-2.5 font-semibold">Statut FRZ</th>
                  <th className="py-2.5 px-2 font-semibold">Année</th>
                  <th className="py-2.5 px-2.5 font-semibold">Chef de zone</th>
                  <th className="py-2.5 px-2.5 font-semibold">Représentant</th>
                  <th className="py-2.5 px-2.5 font-semibold">Statut risque</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Score</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Nb scan</th>
                  <th className="py-2.5 px-2.5 font-semibold">Dernier scan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {paginatedFrigos.map((f, idx) => (
                  <tr
                    key={`${f.serial || 'frigo'}-${startIdx + idx}`}
                    onClick={() => setSelectedFrigo(f)}
                    className="hover:bg-blue-50/60 cursor-pointer transition"
                  >
                    <td className="py-2.5 px-3 font-mono font-medium text-blue-700 whitespace-nowrap">
                      {f.serial}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {f.codeClient}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                      {f.nomClient || '—'}
                    </td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                        {f.statutFrz || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 font-mono whitespace-nowrap">{f.annee || '—'}</td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">{f.chefZone || '—'}</td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">{f.nomRep || '—'}</td>
                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          f.risque === 'Critique' || f.risque === 'Élevé'
                            ? 'bg-rose-100 text-rose-800'
                            : f.risque === 'Moyen'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {f.risque || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold whitespace-nowrap">
                      {f.score}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold text-blue-700 whitespace-nowrap">
                      {f.nbScan}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                      {frDate(f.dateDernScan)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="py-8 text-center bg-slate-50 rounded-xl space-y-2.5">
              <p className="text-xs text-slate-500 font-medium">Aucun frigo avec ces filtres.</p>
              {onResetFilters && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Réinitialiser les filtres</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Barre de pagination */}
        {totalPages > 1 && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2 text-xs">
            <span className="text-slate-500 font-medium">
              Page <strong>{safePage}</strong> sur <strong>{totalPages}</strong> ({fmt(startIdx + 1)} à {fmt(Math.min(startIdx + pageSize, filteredFrigos.length))} sur {fmt(filteredFrigos.length)})
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage(1)}
                disabled={safePage === 1}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:pointer-events-none transition cursor-pointer"
                title="Première page"
                aria-label="Première page"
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
                aria-label="Dernière page"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Fiche Frigo Modal */}
      <FrigoModal frigo={selectedFrigo} onClose={() => setSelectedFrigo(null)} />
    </div>
  );
};
