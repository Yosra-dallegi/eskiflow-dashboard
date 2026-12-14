import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Chart as ChartJS,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
} from 'chart.js';
import {
  ClipboardCheck,
  CheckCircle2,
  Wrench,
  AlertTriangle,
  XCircle,
  Warehouse,
  RefreshCw,
  Download,
  LayoutGrid,
  Table,
  Eye,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  Image as ImageIcon,
  Calendar,
  User
} from 'lucide-react';
import type { FrigoInventaireItem, StatutFrigoInventaire } from '../types/task';
import { exportInventaireExcel } from '../services/exportService';
import { fmt, pct, frDate, computeInventaireStatutFrigo } from '../utils/helpers';

ChartJS.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

interface InventaireTabProps {
  items: FrigoInventaireItem[];
  allItemsCount: number;
  maj: string;
  source?: string;
  isLoading: boolean;
  error?: string | null;
  onRefresh: () => void;
  canExport?: boolean;
  selectedStatutsFrigo?: string[];
  selectedPieces?: string[];
  onQuickFilterEtat?: (val: string[]) => void;
  onQuickFilterStatutFrigo?: (val: string[]) => void;
  onQuickFilterPieces?: (val: string[]) => void;
}

const CHART_FONT_FAMILY = "'Inter', system-ui, sans-serif";

const EXT_LABELS: Array<{ key: keyof FrigoInventaireItem['diagExterne']; label: string }> = [
  { key: 'vitre', label: 'Vitre' },
  { key: 'cles', label: 'Clés' },
  { key: 'roues', label: 'Roues' },
  { key: 'carrosserie', label: 'Carrosserie' },
  { key: 'poignees', label: 'Poignées' },
  { key: 'cacheMoteur', label: 'Cache Moteur' },
  { key: 'afficheur', label: 'Afficheur' },
  { key: 'led', label: 'LED' }
];

const INT_LABELS: Array<{ key: keyof FrigoInventaireItem['diagInterne']; label: string }> = [
  { key: 'compresseur', label: 'Compresseur' },
  { key: 'bouchage', label: 'Bouchage' },
  { key: 'transformateur', label: 'Transformateur' },
  { key: 'cable', label: 'Câble' },
  { key: 'fuite', label: 'Fuite' },
  { key: 'thermostat', label: 'Thermostat' },
  { key: 'panneElec', label: 'Panne Électrique' }
];

function etatBadgeClass(etat: FrigoInventaireItem['etatGlobal']): string {
  switch (etat) {
    case 'Bon état':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'À planifier':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'Urgent':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Non réparable':
      return 'bg-slate-900 text-white border-slate-900';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function statutFrigoBadgeClass(statut?: StatutFrigoInventaire): string {
  switch (statut) {
    case 'Neuf':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Disponible':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'À réparer':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'Irréparable':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Ferraille':
      return 'bg-slate-900 text-white border-slate-900';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function diagPillClass(val: string): string {
  const low = (val || '').toLowerCase();
  if (!low) return 'bg-slate-50 text-slate-400 border-slate-200';
  if (low.includes('non réparable') || low.includes('non reparable')) return 'bg-slate-900 text-white border-slate-900';
  if (low.includes('urgent')) return 'bg-rose-50 text-rose-700 border-rose-200';
  if (low.includes('planifier')) return 'bg-amber-50 text-amber-700 border-amber-200';
  if (low.includes('neuf')) return 'bg-blue-50 text-blue-700 border-blue-200';
  if (low.includes('bon')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export const InventaireTab: React.FC<InventaireTabProps> = ({
  items,
  allItemsCount,
  maj,
  source,
  isLoading,
  error = null,
  onRefresh,
  canExport = true,
  selectedStatutsFrigo = [],
  selectedPieces = [],
  onQuickFilterEtat,
  onQuickFilterStatutFrigo,
  onQuickFilterPieces
}) => {
  const normalizedItems = useMemo(() => items.map(computeInventaireStatutFrigo), [items]);
  const [selectedItem, setSelectedItem] = useState<FrigoInventaireItem | null>(null);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const chartDepotRef = useRef<HTMLCanvasElement | null>(null);
  const chartDefautsRef = useRef<HTMLCanvasElement | null>(null);
  const chartDepotInst = useRef<ChartJS | null>(null);
  const chartDefautsInst = useRef<ChartJS | null>(null);

  useEffect(() => {
    setCurrentPage(1);
  }, [normalizedItems]);

  useEffect(() => {
    if (!selectedItem) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedItem(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem]);

  useEffect(() => {
    return () => {
      chartDepotInst.current?.destroy();
      chartDepotInst.current = null;
      chartDefautsInst.current?.destroy();
      chartDefautsInst.current = null;
    };
  }, []);

  const metrics = useMemo(() => {
    let bon = 0;
    let planifier = 0;
    let urgent = 0;
    let nonRep = 0;
    const statutCounts: Record<StatutFrigoInventaire, number> = {
      'Neuf': 0,
      'Disponible': 0,
      'À réparer': 0,
      'Irréparable': 0,
      'Ferraille': 0
    };
    const uniqueSerials = new Set<string>();
    const depots = new Set<string>();
    const byDepot: Record<string, { neuf: number; disponible: number; aReparer: number; irreparable: number; ferraille: number }> = {};
    const defautCounts: Record<string, { label: string; urgent: number; planifier: number; nonRep: number; total: number }> = {};

    for (const f of [...EXT_LABELS, ...INT_LABELS]) {
      defautCounts[f.key] = { label: f.label, urgent: 0, planifier: 0, nonRep: 0, total: 0 };
    }

    for (const it of normalizedItems) {
      if (it.serial) uniqueSerials.add(it.serial);
      const dep = it.depot || '—';
      depots.add(dep);
      if (!byDepot[dep]) {
        byDepot[dep] = { neuf: 0, disponible: 0, aReparer: 0, irreparable: 0, ferraille: 0 };
      }

      const sf: StatutFrigoInventaire = it.statutFrigo || 'À réparer';
      statutCounts[sf] = (statutCounts[sf] || 0) + 1;
      if (sf === 'Neuf') byDepot[dep].neuf++;
      else if (sf === 'Disponible') byDepot[dep].disponible++;
      else if (sf === 'À réparer') byDepot[dep].aReparer++;
      else if (sf === 'Irréparable') byDepot[dep].irreparable++;
      else byDepot[dep].ferraille++;

      if (it.etatGlobal === 'Bon état') {
        bon++;
      } else if (it.etatGlobal === 'À planifier') {
        planifier++;
      } else if (it.etatGlobal === 'Urgent') {
        urgent++;
      } else {
        nonRep++;
      }

      const tallyField = (key: string, val: string) => {
        const low = (val || '').toLowerCase();
        if (!low || low.includes('bon') || low.includes('neuf')) return;
        const entry = defautCounts[key];
        if (!entry) return;
        entry.total++;
        if (low.includes('non réparable') || low.includes('non reparable')) entry.nonRep++;
        else if (low.includes('urgent')) entry.urgent++;
        else if (low.includes('planifier')) entry.planifier++;
      };

      EXT_LABELS.forEach((f) => tallyField(f.key, it.diagExterne?.[f.key] || ''));
      INT_LABELS.forEach((f) => tallyField(f.key, it.diagInterne?.[f.key] || ''));
    }

    const topDefauts = Object.values(defautCounts)
      .filter((d) => d.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    const depotKeys = Object.keys(byDepot).sort((a, b) => {
      const ta = byDepot[a].neuf + byDepot[a].disponible + byDepot[a].aReparer + byDepot[a].irreparable + byDepot[a].ferraille;
      const tb = byDepot[b].neuf + byDepot[b].disponible + byDepot[b].aReparer + byDepot[b].irreparable + byDepot[b].ferraille;
      return tb - ta;
    });

    const sparePartSummaryMap: Record<string, { label: string; count: number; neufCount: number }> = {};
    let totalSpareParts = 0;
    for (const it of normalizedItems) {
      if (it.statutFrigo !== 'Irréparable' || !Array.isArray(it.piecesRechange)) continue;
      for (const p of it.piecesRechange) {
        totalSpareParts++;
        if (!sparePartSummaryMap[p.label]) {
          sparePartSummaryMap[p.label] = { label: p.label, count: 0, neufCount: 0 };
        }
        sparePartSummaryMap[p.label].count++;
        if (p.etat === 'Neuf') sparePartSummaryMap[p.label].neufCount++;
      }
    }
    const sparePartsSummary = Object.values(sparePartSummaryMap).sort((a, b) => b.count - a.count);

    return {
      total: normalizedItems.length,
      uniqueSerialCount: uniqueSerials.size,
      bon,
      planifier,
      urgent,
      nonRep,
      statutCounts,
      depotCount: depots.size,
      byDepot,
      depotKeys,
      topDefauts,
      sparePartsSummary,
      totalSpareParts
    };
  }, [normalizedItems]);

  // Charts effect
  useEffect(() => {
    if (chartDepotRef.current) {
      const ctx = chartDepotRef.current.getContext('2d');
      if (ctx) {
        const labels = metrics.depotKeys;
        const dNeuf = labels.map((d) => metrics.byDepot[d].neuf);
        const dDisp = labels.map((d) => metrics.byDepot[d].disponible);
        const dRep = labels.map((d) => metrics.byDepot[d].aReparer);
        const dIrr = labels.map((d) => metrics.byDepot[d].irreparable);
        const dFer = labels.map((d) => metrics.byDepot[d].ferraille);

        if (chartDepotInst.current) {
          chartDepotInst.current.data.labels = labels;
          chartDepotInst.current.data.datasets[0].data = dNeuf;
          chartDepotInst.current.data.datasets[1].data = dDisp;
          chartDepotInst.current.data.datasets[2].data = dRep;
          chartDepotInst.current.data.datasets[3].data = dIrr;
          chartDepotInst.current.data.datasets[4].data = dFer;
          chartDepotInst.current.update('none');
        } else {
          chartDepotInst.current = new ChartJS(ctx, {
            type: 'bar',
            data: {
              labels,
              datasets: [
                { label: 'Neuf', data: dNeuf, backgroundColor: '#2563EB', borderRadius: 4 },
                { label: 'Disponible', data: dDisp, backgroundColor: '#10B981', borderRadius: 4 },
                { label: 'À réparer', data: dRep, backgroundColor: '#F59E0B', borderRadius: 4 },
                { label: 'Irréparable', data: dIrr, backgroundColor: '#EF4444', borderRadius: 4 },
                { label: 'Ferraille', data: dFer, backgroundColor: '#0F172A', borderRadius: 4 }
              ]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { position: 'bottom', labels: { boxWidth: 11, font: { family: CHART_FONT_FAMILY, size: 11 } } }
              },
              scales: {
                x: { stacked: true, grid: { display: false }, ticks: { font: { family: CHART_FONT_FAMILY, size: 11 } } },
                y: { stacked: true, beginAtZero: true, ticks: { precision: 0, font: { family: CHART_FONT_FAMILY, size: 11 } } }
              }
            }
          });
        }
      }
    }

    if (chartDefautsRef.current) {
      const ctx = chartDefautsRef.current.getContext('2d');
      if (ctx) {
        const labels = metrics.topDefauts.map((d) => d.label);
        const dPlan = metrics.topDefauts.map((d) => d.planifier);
        const dUrg = metrics.topDefauts.map((d) => d.urgent);
        const dNonRep = metrics.topDefauts.map((d) => d.nonRep);

        if (chartDefautsInst.current) {
          chartDefautsInst.current.data.labels = labels;
          chartDefautsInst.current.data.datasets[0].data = dPlan;
          chartDefautsInst.current.data.datasets[1].data = dUrg;
          chartDefautsInst.current.data.datasets[2].data = dNonRep;
          chartDefautsInst.current.update('none');
        } else {
          chartDefautsInst.current = new ChartJS(ctx, {
            type: 'bar',
            data: {
              labels,
              datasets: [
                { label: 'À planifier', data: dPlan, backgroundColor: '#F59E0B', borderRadius: 4 },
                { label: 'Urgent', data: dUrg, backgroundColor: '#EF4444', borderRadius: 4 },
                { label: 'Non réparable', data: dNonRep, backgroundColor: '#1E293B', borderRadius: 4 }
              ]
            },
            options: {
              indexAxis: 'y',
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { position: 'bottom', labels: { boxWidth: 11, font: { family: CHART_FONT_FAMILY, size: 11 } } }
              },
              scales: {
                x: { stacked: true, beginAtZero: true, ticks: { precision: 0, font: { family: CHART_FONT_FAMILY, size: 11 } } },
                y: { stacked: true, grid: { display: false }, ticks: { font: { family: CHART_FONT_FAMILY, size: 11 } } }
              }
            }
          });
        }
      }
    }
  }, [metrics]);

  const totalPages = Math.max(1, Math.ceil(normalizedItems.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return normalizedItems.slice(start, start + pageSize);
  }, [normalizedItems, safePage, pageSize]);

  return (
    <div className="space-y-4">
      {/* Header Band */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-950 text-indigo-200">
              <ClipboardCheck className="w-3.5 h-3.5 text-indigo-400" />
              DIRECTION & LOGISTIQUE
            </span>
            <span className="text-xs text-slate-500">
              {maj ? `Mise à jour : ${maj}` : source || 'Source Google Drive'}
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 mt-1.5 tracking-tight">
            Inventaire Technique des Frigos (Dépôts)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            <strong className="text-slate-800 tabular-nums">{fmt(items.length)}</strong> contrôles affichés
            {items.length !== allItemsCount ? ` sur ${fmt(allItemsCount)}` : ''} ·{' '}
            <strong className="text-slate-800 tabular-nums">{fmt(metrics.uniqueSerialCount)}</strong> n° série distincts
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

          {canExport && (
            <button
              type="button"
              disabled={isExporting}
              onClick={async () => {
                setIsExporting(true);
                setExportNotice(null);
                try {
                  const res = await exportInventaireExcel(normalizedItems);
                  if (!res.ok && res.message) setExportNotice(res.message);
                } finally {
                  setIsExporting(false);
                }
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Export...' : 'Exporter Excel'}</span>
            </button>
          )}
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

      {error && (
        <div role="alert" className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-900 shadow-xs">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Impossible de charger l'inventaire frigos</div>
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

      {isLoading && items.length === 0 && !error && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-slate-600">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
          <div className="text-sm font-semibold">Chargement de l'inventaire frigos...</div>
        </div>
      )}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {[
          {
            title: 'Contrôles',
            value: fmt(metrics.total),
            sub: `${fmt(metrics.uniqueSerialCount)} serials distincts`,
            icon: ClipboardCheck,
            iconColor: 'text-indigo-600 bg-indigo-50',
            onClick: onQuickFilterEtat ? () => onQuickFilterEtat([]) : undefined
          },
          {
            title: 'En bon état',
            value: fmt(metrics.bon),
            sub: `${pct(metrics.bon, metrics.total)}% du périmètre`,
            icon: CheckCircle2,
            iconColor: 'text-emerald-600 bg-emerald-50',
            onClick: onQuickFilterEtat ? () => onQuickFilterEtat(['Bon état']) : undefined
          },
          {
            title: 'À planifier',
            value: fmt(metrics.planifier),
            sub: `${pct(metrics.planifier, metrics.total)}% intervention`,
            icon: Wrench,
            iconColor: 'text-amber-600 bg-amber-50',
            onClick: onQuickFilterEtat ? () => onQuickFilterEtat(['À planifier']) : undefined
          },
          {
            title: 'Urgent',
            value: fmt(metrics.urgent),
            sub: `${pct(metrics.urgent, metrics.total)}% priorité haute`,
            icon: AlertTriangle,
            iconColor: 'text-rose-600 bg-rose-50',
            onClick: onQuickFilterEtat ? () => onQuickFilterEtat(['Urgent']) : undefined
          },
          {
            title: 'Non réparable',
            value: fmt(metrics.nonRep),
            sub: 'Irréparable / Ferraille',
            icon: XCircle,
            iconColor: 'text-slate-700 bg-slate-100',
            onClick: onQuickFilterEtat ? () => onQuickFilterEtat(['Non réparable']) : undefined
          },
          {
            title: 'Dépôts',
            value: fmt(metrics.depotCount),
            sub: metrics.depotKeys.slice(0, 4).join(' · ') || '—',
            icon: Warehouse,
            iconColor: 'text-blue-600 bg-blue-50',
            onClick: undefined
          }
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={card.onClick}
              disabled={!card.onClick}
              className={`text-left bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs transition ${
                card.onClick ? 'hover:border-indigo-300 hover:shadow-xs cursor-pointer' : 'cursor-default'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-500">{card.title}</span>
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${card.iconColor}`}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="text-xl font-bold text-slate-900 mt-1.5 tabular-nums">{card.value}</div>
              <div className="text-[11px] text-slate-500 mt-0.5 truncate">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Synthèse Statut Frigo (règle AppSheet) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Statut Frigo calculé (15 points de contrôle)
            </h3>
          </div>
          {onQuickFilterStatutFrigo && selectedStatutsFrigo.length > 0 && (
            <button
              type="button"
              onClick={() => onQuickFilterStatutFrigo([])}
              className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              Réinitialiser filtre statut ({selectedStatutsFrigo.length})
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {([
            { key: 'Neuf', label: 'Neuf', desc: '15/15 Neuf', count: metrics.statutCounts['Neuf'], cls: 'border-blue-200 bg-blue-50/60 text-blue-800' },
            { key: 'Disponible', label: 'Disponible', desc: '15/15 Bon/Neuf', count: metrics.statutCounts['Disponible'], cls: 'border-emerald-200 bg-emerald-50/60 text-emerald-800' },
            { key: 'À réparer', label: 'À réparer', desc: 'Critique OK', count: metrics.statutCounts['À réparer'], cls: 'border-amber-200 bg-amber-50/60 text-amber-800' },
            { key: 'Irréparable', label: 'Irréparable', desc: 'Critique KO & >0 Bon', count: metrics.statutCounts['Irréparable'], cls: 'border-rose-200 bg-rose-50/60 text-rose-800' },
            { key: 'Ferraille', label: 'Ferraille', desc: '0 Bon ou 15 NR', count: metrics.statutCounts['Ferraille'], cls: 'border-slate-300 bg-slate-100 text-slate-800' }
          ] as Array<{ key: StatutFrigoInventaire; label: string; desc: string; count: number; cls: string }>).map((st) => {
            const isSelected = selectedStatutsFrigo.includes(st.key);
            return (
              <button
                key={st.key}
                type="button"
                aria-pressed={isSelected}
                onClick={onQuickFilterStatutFrigo ? () => {
                  const next = isSelected
                    ? selectedStatutsFrigo.filter((x) => x !== st.key)
                    : [st.key];
                  onQuickFilterStatutFrigo(next);
                } : undefined}
                disabled={!onQuickFilterStatutFrigo}
                className={`text-left rounded-xl border p-2.5 transition ${st.cls} ${
                  isSelected ? 'ring-2 ring-indigo-600 shadow-xs' : ''
                } ${onQuickFilterStatutFrigo ? 'hover:shadow-xs cursor-pointer' : 'cursor-default'}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold">{st.label}</span>
                  <span className="text-[11px] font-semibold tabular-nums">{pct(st.count, metrics.total)}%</span>
                </div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5">{fmt(st.count)}</div>
                <div className="text-[10px] opacity-80 truncate">{st.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pièces de rechange disponibles sur les frigos Irréparables */}
      {metrics.statutCounts['Irréparable'] > 0 && (
        <div className="bg-emerald-50/50 border border-emerald-200 rounded-2xl p-3.5 shadow-2xs">
          <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-700 text-white text-[10px] font-bold">
                <Wrench className="w-3 h-3" />
                PIÈCES DE RECHANGE DISPONIBLES
              </span>
              <span className="text-xs font-semibold text-emerald-950">
                {fmt(metrics.totalSpareParts)} pièce{metrics.totalSpareParts > 1 ? 's' : ''} récupérable{metrics.totalSpareParts > 1 ? 's' : ''} sur{' '}
                {fmt(metrics.statutCounts['Irréparable'])} frigo{metrics.statutCounts['Irréparable'] > 1 ? 's' : ''} irréparable{metrics.statutCounts['Irréparable'] > 1 ? 's' : ''}
              </span>
            </div>
            {onQuickFilterPieces && selectedPieces.length > 0 && (
              <button
                type="button"
                onClick={() => onQuickFilterPieces([])}
                className="text-[11px] font-semibold text-emerald-800 hover:underline cursor-pointer"
              >
                Tout afficher
              </button>
            )}
          </div>
          {metrics.sparePartsSummary.length === 0 ? (
            <p className="text-xs text-emerald-800">Aucune pièce physique exploitable recensée sur ces frigos.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {metrics.sparePartsSummary.map((sp) => {
                const active = selectedPieces.includes(sp.label);
                return (
                  <button
                    key={sp.label}
                    type="button"
                    aria-pressed={active}
                    onClick={onQuickFilterPieces ? () => {
                      const next = active
                        ? selectedPieces.filter((x) => x !== sp.label)
                        : [...selectedPieces, sp.label];
                      onQuickFilterPieces(next);
                    } : undefined}
                    disabled={!onQuickFilterPieces}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                        : 'bg-white text-emerald-900 border-emerald-200 hover:border-emerald-400'
                    } ${onQuickFilterPieces ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <span>{sp.label}</span>
                    <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums ${
                      active ? 'bg-emerald-900 text-emerald-100' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      ×{fmt(sp.count)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900">Statut Frigo par Dépôt</h3>
          <p className="text-[11px] text-slate-500 mb-3">Répartition Neuf, Disponible, À réparer, Irréparable &amp; Ferraille</p>
          <div className="h-64 relative">
            <canvas ref={chartDepotRef} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs">
          <h3 className="text-sm font-bold text-slate-900">Top anomalies détectées (15 points de contrôle)</h3>
          <p className="text-[11px] text-slate-500 mb-3">Composants nécessitant intervention ou remplacement</p>
          <div className="h-64 relative">
            <canvas ref={chartDefautsRef} />
          </div>
        </div>
      </div>

      {/* List Controls + Table/Cards */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-800">
            Détail des fiches d'inventaire ({fmt(items.length)})
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Nombre de lignes par page"
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
              className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-700"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>

            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Tableau</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                  viewMode === 'cards' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Cartes</span>
              </button>
            </div>
          </div>
        </div>

        {paginatedItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aucun contrôle d'inventaire ne correspond aux filtres sélectionnés.
          </div>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Dépôt</th>
                  <th className="py-2.5 px-3">N° Série</th>
                  <th className="py-2.5 px-3">Habillage</th>
                  <th className="py-2.5 px-3">Statut Frigo</th>
                  <th className="py-2.5 px-3">Pièces dispo (Irréparable)</th>
                  <th className="py-2.5 px-3">Nb Bon</th>
                  <th className="py-2.5 px-3">État Global</th>
                  <th className="py-2.5 px-3">Contrôleur</th>
                  <th className="py-2.5 px-3 text-right">Fiche</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedItems.map((it) => {
                  return (
                    <tr key={`${it.id}-${it.serial}`} className="hover:bg-slate-50/80 transition">
                      <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-700 tabular-nums">
                        {frDate(it.date)}{it.heure ? ` · ${it.heure}` : ''}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 font-bold text-[11px]">
                          {it.depot || '—'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{it.serial || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-700">{it.habillage || '—'}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${statutFrigoBadgeClass(it.statutFrigo)}`}>
                          {it.statutFrigo || '—'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[230px]">
                        {it.statutFrigo === 'Irréparable' ? (
                          it.piecesRechange && it.piecesRechange.length > 0 ? (
                            <div
                              className="flex flex-wrap gap-1 items-center"
                              title={it.piecesRechange.map((p) => (p.etat === 'Neuf' ? `${p.label} (Neuf)` : p.label)).join(', ')}
                            >
                              {it.piecesRechange.slice(0, 3).map((p) => (
                                <span
                                  key={p.key}
                                  className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold whitespace-nowrap"
                                >
                                  {p.label}
                                </span>
                              ))}
                              {it.piecesRechange.length > 3 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold">
                                  +{it.piecesRechange.length - 3}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Aucune</span>
                          )
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-semibold text-slate-700">
                        {it.nbBonEtat}/15
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${etatBadgeClass(it.etatGlobal)}`}>
                          {it.etatGlobal}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 truncate max-w-[180px]">{it.utilisateur || '—'}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedItem(it)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold cursor-pointer transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Détails</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 p-3.5">
            {paginatedItems.map((it) => {
              const nbDefauts = it.nbPlanifier + it.nbUrgent + it.nbNonReparable;
              return (
                <div
                  key={`${it.id}-${it.serial}`}
                  className="border border-slate-200 rounded-xl p-3.5 hover:border-indigo-300 transition bg-white flex flex-col justify-between gap-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-bold">
                          #{it.serial || it.id}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-[11px] font-bold">
                          {it.depot || '—'}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-700 mt-1">
                        {it.habillage || 'Habillage non précisé'} · Nb Bon : {it.nbBonEtat}/15
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${statutFrigoBadgeClass(it.statutFrigo)}`}>
                      {it.statutFrigo || it.etatGlobal}
                    </span>
                  </div>

                  {it.statutFrigo === 'Irréparable' && (
                    <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-2">
                      <div className="text-[10px] font-bold uppercase text-emerald-800 mb-1">
                        Pièces dispo ({it.piecesRechange?.length || 0})
                      </div>
                      {it.piecesRechange && it.piecesRechange.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {it.piecesRechange.map((p) => (
                            <span
                              key={p.key}
                              className="px-1.5 py-0.5 rounded bg-white text-emerald-800 border border-emerald-200 text-[10px] font-semibold"
                            >
                              {p.label}{p.etat === 'Neuf' ? ' (Neuf)' : ''}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-emerald-700">Aucune pièce récupérable</span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    <span className="truncate">
                      {frDate(it.date)}{it.heure ? ` · ${it.heure}` : ''} · {nbDefauts} défaut{nbDefauts > 1 ? 's' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedItem(it)}
                      className="inline-flex items-center gap-1 text-indigo-600 font-bold hover:underline cursor-pointer shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Diagnostics</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page <strong>{safePage}</strong> / {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Première page"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage(1)}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronsLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Page précédente"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Page suivante"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Dernière page"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronsRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Diagnostics Externe / Interne */}
      {selectedItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventaire-modal-title"
          onClick={() => setSelectedItem(null)}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#0F172A] text-white flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                    Série #{selectedItem.serial || '—'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-800 text-slate-200">
                    Dépôt : {selectedItem.depot || '—'}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${statutFrigoBadgeClass(selectedItem.statutFrigo)}`}>
                    {selectedItem.statutFrigo || '—'}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${etatBadgeClass(selectedItem.etatGlobal)}`}>
                    {selectedItem.etatGlobal}
                  </span>
                </div>
                <h3 id="inventaire-modal-title" className="text-base sm:text-lg font-bold mt-1.5">
                  Fiche Inventaire #{selectedItem.id} · {selectedItem.habillage || 'Habillage non précisé'}
                </h3>
                <div className="flex items-center gap-3 text-xs text-slate-300 mt-1 flex-wrap">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {frDate(selectedItem.date)}{selectedItem.heure ? ` à ${selectedItem.heure}` : ''}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3.5 h-3.5" />
                    {selectedItem.utilisateur || '—'}
                  </span>
                  {selectedItem.statut && (
                    <span className="font-semibold text-amber-300">Statut : {selectedItem.statut}</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Fermer la fiche inventaire"
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 bg-slate-50/40 text-xs">
              {/* Synthèse Statut Frigo (AppSheet) */}
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Statut Frigo</div>
                  <div className="mt-1">
                    <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${statutFrigoBadgeClass(selectedItem.statutFrigo)}`}>
                      {selectedItem.statutFrigo || '—'}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Nb_Bon</div>
                  <div className="text-sm font-extrabold text-emerald-700 tabular-nums mt-0.5">{selectedItem.nbBonEtat} / 15</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Nb_Neuf</div>
                  <div className="text-sm font-extrabold text-blue-700 tabular-nums mt-0.5">{selectedItem.nbNeuf ?? 0} / 15</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Nb_NR</div>
                  <div className="text-sm font-extrabold text-rose-700 tabular-nums mt-0.5">{selectedItem.nbNonReparable} / 15</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-slate-400">Critique_OK</div>
                  <div className={`text-sm font-extrabold mt-0.5 ${selectedItem.critiqueOk ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {selectedItem.critiqueOk ? 'Oui' : 'Non'}
                  </div>
                </div>
              </div>

              {/* Pièces de rechange disponibles si le frigo est Irréparable */}
              {selectedItem.statutFrigo === 'Irréparable' && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h4 className="font-bold text-emerald-950 uppercase text-[11px] tracking-wider flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-emerald-700" />
                      Pièces de rechange disponibles ({selectedItem.piecesRechange?.length || 0} / 12 composants)
                    </h4>
                  </div>
                  {selectedItem.piecesRechange && selectedItem.piecesRechange.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedItem.piecesRechange.map((p) => (
                        <span
                          key={p.key}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                            p.etat === 'Neuf'
                              ? 'bg-blue-50 text-blue-800 border-blue-200'
                              : 'bg-white text-emerald-800 border-emerald-200'
                          }`}
                        >
                          <span>{p.label}</span>
                          <span className="text-[10px] opacity-80">({p.etat})</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-800">Aucune pièce physique en bon état ou neuve disponible sur ce frigo.</p>
                  )}
                </div>
              )}

              <div>
                <h4 className="font-bold text-slate-900 uppercase text-[11px] tracking-wider mb-2.5">
                  Diagnostic Externe (8 points)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {EXT_LABELS.map((f) => {
                    const rawVal = selectedItem.diagExterne?.[f.key] || '';
                    const val = rawVal || 'Non renseigné';
                    return (
                      <div key={f.key} className="bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">{f.label}</span>
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${diagPillClass(rawVal)}`}>
                          {val}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 uppercase text-[11px] tracking-wider mb-2.5">
                  Diagnostic Interne (7 points)
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {INT_LABELS.map((f) => {
                    const rawVal = selectedItem.diagInterne?.[f.key] || '';
                    const val = rawVal || 'Non renseigné';
                    return (
                      <div key={f.key} className="bg-white border border-slate-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-700">{f.label}</span>
                        <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${diagPillClass(rawVal)}`}>
                          {val}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {selectedItem.image && (
                <div className="bg-white border border-slate-200 rounded-xl p-3 flex items-center gap-2 text-slate-600">
                  <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate font-mono text-[11px]">Photo AppSheet : {selectedItem.image}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
