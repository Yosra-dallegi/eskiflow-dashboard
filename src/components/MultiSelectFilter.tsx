import React, { useState, useRef, useEffect, useMemo, useId } from 'react';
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
  darkTheme?: boolean;
}

export const MultiSelectFilter: React.FC<MultiSelectFilterProps> = ({
  label,
  placeholder = 'Tous',
  options,
  selectedValues,
  onChange,
  disabled = false,
  darkTheme = false
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const labelId = useId();
  const listboxId = useId();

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

  // Fermer le dropdown en cliquant à l'extérieur ou sur Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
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
    onChange(normalizedOptions.map((o) => o.value));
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
    return `${selectedValues.length} sélectionné(s)`;
  }, [selectedValues, normalizedOptions, placeholder]);

  return (
    <div className="flex flex-col text-xs font-medium text-slate-500 gap-1 relative" ref={containerRef}>
      <div className="flex items-center justify-between">
        <span id={labelId} className={darkTheme ? 'font-medium text-slate-300' : 'font-semibold text-slate-700'}>
          {label}
        </span>
        {selectedValues.length > 0 && (
          <button
            type="button"
            onClick={handleClearAll}
            className={darkTheme ? 'text-[10px] text-emerald-400 hover:underline font-semibold cursor-pointer' : 'text-[10px] text-blue-600 hover:text-blue-800 font-semibold cursor-pointer'}
          >
            Effacer
          </button>
        )}
      </div>

      {/* Bouton déclencheur */}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-labelledby={labelId}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between text-left text-xs font-normal rounded-lg p-2 transition cursor-pointer ${
          darkTheme
            ? `bg-[#141A24] border ${isOpen ? 'border-emerald-500 ring-1 ring-emerald-500/30' : 'border-slate-800 hover:border-slate-700'}`
            : `bg-slate-50 border ${isOpen ? 'border-blue-500 bg-white ring-2 ring-blue-100' : 'border-slate-200 hover:bg-slate-100/70'}`
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1 mr-1">
          {selectedValues.length > 0 ? (
            <span className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
              darkTheme ? 'bg-emerald-500 text-slate-950' : 'bg-blue-600 text-white'
            }`}>
              {selectedValues.length}
            </span>
          ) : null}
          <span className={`truncate text-xs ${
            selectedValues.length > 0
              ? (darkTheme ? 'font-semibold text-white' : 'font-semibold text-slate-900')
              : (darkTheme ? 'text-slate-400' : 'text-slate-500')
          }`}>
            {summaryText}
          </span>
        </div>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform text-slate-400 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Menu popover */}
      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-multiselectable="true"
          aria-labelledby={labelId}
          className={`absolute top-[calc(100%+4px)] left-0 w-full min-w-[220px] rounded-xl shadow-xl z-50 p-2 space-y-2 animate-in fade-in slide-in-from-top-1 duration-150 ${
            darkTheme ? 'bg-[#11161F] border border-slate-700 text-slate-200' : 'bg-white border border-slate-200'
          }`}
        >
          {/* Barre de recherche si plus de 5 options */}
          {normalizedOptions.length > 5 && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label={`Filtrer ${label}`}
                placeholder="Filtrer..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`w-full pl-8 pr-7 py-1.5 text-xs rounded-lg focus:outline-none ${
                  darkTheme
                    ? 'bg-[#18202C] border border-slate-700 text-slate-100 placeholder-slate-400 focus:border-emerald-500'
                    : 'bg-slate-50 border border-slate-200 text-slate-800 focus:bg-white focus:border-blue-500'
                }`}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Effacer la recherche"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Raccourcis Tout cocher / Tout effacer */}
          <div className={`flex items-center justify-between px-1 pb-1 border-b text-[11px] ${darkTheme ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={handleSelectAll}
              className={darkTheme ? 'text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer' : 'text-blue-600 hover:text-blue-800 font-semibold cursor-pointer'}
            >
              Tout cocher
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              className={darkTheme
                ? 'text-slate-400 hover:text-slate-200 font-medium cursor-pointer'
                : 'text-slate-600 hover:text-slate-900 font-medium cursor-pointer'}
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
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isChecked}
                    onClick={() => toggleOption(opt.value)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        toggleOption(opt.value);
                      }
                    }}
                    className={`w-full text-left flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition select-none focus:outline-none focus:ring-2 ${
                      darkTheme
                        ? (isChecked ? 'bg-emerald-500/15 text-emerald-300 font-semibold focus:ring-emerald-500/50' : 'text-slate-300 hover:bg-slate-800 focus:ring-emerald-500/50')
                        : (isChecked ? 'bg-blue-50 text-blue-900 font-semibold focus:ring-blue-400/50' : 'text-slate-700 hover:bg-slate-100 focus:ring-blue-400/50')
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
                      <span
                        aria-hidden="true"
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition ${
                          darkTheme
                            ? (isChecked ? 'bg-emerald-500 border-emerald-500 text-slate-950' : 'border-slate-600 bg-[#18202C]')
                            : (isChecked ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white')
                        }`}
                      >
                        {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                      <span className="truncate">{opt.label}</span>
                    </div>
                    {opt.count !== undefined && (
                      <span className="text-[10px] text-slate-400 font-mono">
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
