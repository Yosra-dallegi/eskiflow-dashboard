import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Check, X, Search } from 'lucide-react';

export interface MultiSelectOption {
  value: string;
  label: string;
  count?: number;
}

interface MultiSelectFilterProps {
  label: string;
  placeholder?: string;
  options: (string | MultiSelectOption)[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
  nudeTheme?: boolean;
}

export const MultiSelectFilter: React.FC<MultiSelectFilterProps> = ({
  label,
  placeholder = 'Tous',
  options,
  selectedValues,
  onChange,
  disabled = false,
  nudeTheme = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  // Normaliser les options
  const normalizedOptions: MultiSelectOption[] = useMemo(() => {
    return options.map((opt) => {
      if (typeof opt === 'string') {
        return { value: opt, label: opt };
      }
      return opt;
    });
  }, [options]);

  // Filtrer selon la recherche interne
  const filteredOptions = useMemo(() => {
    if (!search.trim()) return normalizedOptions;
    const q = search.trim().toLowerCase();
    return normalizedOptions.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [normalizedOptions, search]);

  // Fermer le dropdown en cliquant à l'extérieur
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const toggleOption = (val: string) => {
    if (selectedValues.includes(val)) {
      onChange(selectedValues.filter((v) => v !== val));
    } else {
      onChange([...selectedValues, val]);
    }
  };

  const handleSelectAll = () => {
    const allVals = normalizedOptions.map((o) => o.value);
    onChange(allVals);
  };

  const handleClearAll = () => {
    onChange([]);
  };

  // Libellé de résumé
  const summaryText = useMemo(() => {
    if (selectedValues.length === 0) return placeholder;
    if (selectedValues.length === 1) {
      const match = normalizedOptions.find((o) => o.value === selectedValues[0]);
      return match ? match.label : selectedValues[0];
    }
    return `${selectedValues.length} sélectionnés`;
  }, [selectedValues, normalizedOptions, placeholder]);

  return (
    <div className="flex flex-col text-xs font-medium text-slate-500 gap-1 relative" ref={containerRef}>
      <div className="flex items-center justify-between">
        <span className={nudeTheme ? 'font-medium text-slate-300' : 'font-semibold text-slate-700'}>{label}</span>
        {selectedValues.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className={nudeTheme ? 'text-[10px] text-emerald-400 hover:underline font-semibold cursor-pointer' : 'text-[10px] text-blue-600 hover:text-blue-800 font-semibold cursor-pointer'}
          >
            Effacer
          </button>
        )}
      </div>

      {/* Bouton déclencheur */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between text-left text-xs font-normal rounded-lg p-2 transition cursor-pointer ${
          nudeTheme
            ? `bg-[#141A24] border ${isOpen ? 'border-emerald-500 ring-1 ring-emerald-500/30' : 'border-slate-800 hover:border-slate-700'}`
            : `bg-slate-50 border ${isOpen ? 'border-blue-500 bg-white ring-2 ring-blue-100' : 'border-slate-200 hover:bg-slate-100/70'}`
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-1">
          {selectedValues.length > 0 ? (
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
              nudeTheme ? 'bg-emerald-500 text-slate-950' : 'bg-blue-600 text-white'
            }`}>
              {selectedValues.length}
            </span>
          ) : null}
          <span className={`truncate text-xs ${
            selectedValues.length > 0
              ? (nudeTheme ? 'font-semibold text-white' : 'font-semibold text-slate-900')
              : (nudeTheme ? 'text-slate-400' : 'text-slate-500')
          }`}>
            {summaryText}
          </span>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${nudeTheme ? 'text-slate-400' : 'text-slate-400'} ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Menu popover */}
      {isOpen && (
        <div className={`absolute top-[calc(100%+4px)] left-0 w-full min-w-[220px] rounded-xl shadow-xl z-50 p-2 space-y-2 animate-in fade-in slide-in-from-top-1 duration-150 ${
          nudeTheme ? 'bg-[#11161F] border border-slate-700 text-slate-200' : 'bg-white border border-slate-200'
        }`}>
          {/* Barre de recherche si plus de 5 options */}
          {normalizedOptions.length > 5 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filtrer..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg focus:outline-none ${
                  nudeTheme
                    ? 'bg-[#18202C] border border-slate-700 text-slate-100 placeholder-slate-400 focus:border-emerald-500'
                    : 'bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500'
                }`}
                autoFocus
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Raccourcis Tout cocher / Tout effacer */}
          <div className={`flex items-center justify-between px-1 pb-1 border-b text-[11px] ${nudeTheme ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={handleSelectAll}
              className={nudeTheme ? 'text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer' : 'text-blue-600 hover:text-blue-800 font-semibold cursor-pointer'}
            >
              Tout cocher
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Tout désélectionner
            </button>
          </div>

          {/* Liste déroulante des options */}
          <div className="max-h-52 overflow-y-auto space-y-0.5 pr-1">
            {filteredOptions.length === 0 ? (
              <div className="py-3 text-center text-slate-400 text-xs">
                Aucune option trouvée
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isChecked = selectedValues.includes(opt.value);
                return (
                  <label
                    key={opt.value}
                    onClick={() => toggleOption(opt.value)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition select-none ${
                      nudeTheme
                        ? (isChecked ? 'bg-emerald-500/15 text-emerald-300 font-semibold' : 'text-slate-300 hover:bg-slate-800')
                        : (isChecked ? 'bg-blue-50 text-blue-900 font-semibold' : 'text-slate-700 hover:bg-slate-100')
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
                      <div
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition ${
                          nudeTheme
                            ? (isChecked ? 'bg-emerald-500 border-emerald-500 text-slate-950' : 'border-slate-600 bg-[#18202C]')
                            : (isChecked ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white')
                        }`}
                      >
                        {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </div>
                      <span className="truncate">{opt.label}</span>
                    </div>
                    {opt.count !== undefined && (
                      <span className="text-[10px] text-slate-400 font-mono">
                        {opt.count}
                      </span>
                    )}
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
