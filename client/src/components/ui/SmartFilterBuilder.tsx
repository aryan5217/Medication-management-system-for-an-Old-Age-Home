import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, SlidersHorizontal, X } from 'lucide-react';

export type FilterOperator = 'is-any' | 'is-not';
export type FilterLogicMode = 'and' | 'or';

export interface FilterOption {
  value: string;
  label: string;
  meta?: string;
}

export interface FilterFieldConfig<K extends string = string> {
  key: K;
  label: string;
  options: FilterOption[];
  searchable?: boolean;
}

export interface SmartFilterCondition<K extends string = string> {
  id: string;
  field: K;
  operator: FilterOperator;
  values: string[];
}

export interface SmartFilterBuilderProps<K extends string = string> {
  fields: FilterFieldConfig<K>[];
  filters: SmartFilterCondition<K>[];
  onFiltersChange: React.Dispatch<React.SetStateAction<SmartFilterCondition<K>[]>>;
  logic: FilterLogicMode;
  onLogicChange: (logic: FilterLogicMode) => void;
  resultsCount: number;
  totalCount: number;
  unitLabel?: string;
  className?: string;
}

/**
 * Evaluates structured multi-condition filters (is-any / is-not, AND / OR)
 * against any record given a field-value extractor.
 */
export function matchesSmartFilters<T, K extends string>(
  item: T,
  filters: SmartFilterCondition<K>[],
  logic: FilterLogicMode,
  getFieldValues: (item: T, field: K) => string | string[],
): boolean {
  const active = filters.filter((f) => f.values.length > 0);
  if (active.length === 0) return true;

  const evaluateCondition = (cond: SmartFilterCondition<K>): boolean => {
    const raw = getFieldValues(item, cond.field);
    const itemValues = Array.isArray(raw) ? raw : [raw];
    const hasOverlap = itemValues.some((val) => cond.values.includes(val));
    return cond.operator === 'is-any' ? hasOverlap : !hasOverlap;
  };

  return logic === 'and'
    ? active.every(evaluateCondition)
    : active.some(evaluateCondition);
}

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  'is-any': 'is any of',
  'is-not': 'is not',
};

function useDismissPopover(
  isOpen: boolean,
  containerRef: React.RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, containerRef, onClose]);
}

function AddFilterMenu<K extends string>({
  fields,
  existingFields,
  onSelectField,
}: {
  fields: FilterFieldConfig<K>[];
  existingFields: Set<K>;
  onSelectField: (field: FilterFieldConfig<K>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useDismissPopover(open, containerRef, () => {
    setOpen(false);
    setQuery('');
  });

  useEffect(() => {
    if (open) {
      window.requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open]);

  const filteredFields = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return fields;
    return fields.filter((f) => f.label.toLowerCase().includes(q));
  }, [fields, query]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-8 items-center gap-1.5 rounded-input border border-rule bg-surface px-2.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-muted/60 hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus whitespace-nowrap"
      >
        <Plus className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
        Add filter
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Choose field to filter"
          className="absolute left-0 top-full z-40 mt-1.5 w-60 rounded-card border border-rule bg-surface p-1.5 shadow-lift"
        >
          <div className="px-2 pb-1.5 pt-1">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Find field..."
                aria-label="Find filter field"
                className="h-8 w-full rounded-input border border-rule bg-paper pl-7 pr-2 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto py-0.5">
            {filteredFields.length === 0 ? (
              <p className="px-2.5 py-3 text-center text-xs text-muted">No matching fields</p>
            ) : (
              filteredFields.map((field) => {
                const isActive = existingFields.has(field.key);
                return (
                  <button
                    key={field.key}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onSelectField(field);
                      setOpen(false);
                      setQuery('');
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-input px-2.5 py-1.5 text-left text-xs text-ink transition-colors duration-100 hover:bg-paper-2 focus-visible:bg-paper-2 focus-visible:outline-none"
                  >
                    <span className="truncate font-medium">{field.label}</span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted">
                      {isActive ? 'Added' : `${field.options.length}`}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function FilterTokenChip<K extends string>({
  condition,
  fieldConfig,
  defaultOpen,
  onOpened,
  onUpdate,
  onRemove,
}: {
  condition: SmartFilterCondition<K>;
  fieldConfig: FilterFieldConfig<K>;
  defaultOpen: boolean;
  onOpened: () => void;
  onUpdate: (next: SmartFilterCondition<K>) => void;
  onRemove: () => void;
}) {
  const [operatorOpen, setOperatorOpen] = useState(false);
  const [valuesOpen, setValuesOpen] = useState(defaultOpen);
  const [optionQuery, setOptionQuery] = useState('');
  const operatorRef = useRef<HTMLDivElement>(null);
  const valuesRef = useRef<HTMLDivElement>(null);
  const optionSearchRef = useRef<HTMLInputElement>(null);

  useDismissPopover(operatorOpen, operatorRef, () => setOperatorOpen(false));
  useDismissPopover(valuesOpen, valuesRef, () => {
    setValuesOpen(false);
    setOptionQuery('');
  });

  useEffect(() => {
    if (defaultOpen) {
      setValuesOpen(true);
      onOpened();
    }
  }, [defaultOpen, onOpened]);

  useEffect(() => {
    if (valuesOpen) {
      window.requestAnimationFrame(() => optionSearchRef.current?.focus());
    }
  }, [valuesOpen]);

  const filteredOptions = useMemo(() => {
    const q = optionQuery.trim().toLowerCase();
    if (!q) return fieldConfig.options;
    return fieldConfig.options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.meta && opt.meta.toLowerCase().includes(q)),
    );
  }, [fieldConfig.options, optionQuery]);

  const toggleValue = (val: string) => {
    const nextValues = condition.values.includes(val)
      ? condition.values.filter((v) => v !== val)
      : [...condition.values, val];
    onUpdate({ ...condition, values: nextValues });
  };

  const selectedLabels = condition.values.map(
    (val) => fieldConfig.options.find((opt) => opt.value === val)?.label ?? val,
  );

  const summaryText =
    selectedLabels.length === 0
      ? 'Select values'
      : selectedLabels.length === 1
        ? selectedLabels[0]
        : `${selectedLabels[0]} +${selectedLabels.length - 1}`;

  return (
    <div className="inline-flex h-8 items-center rounded-input border border-rule bg-surface text-xs shadow-sm">
      <span className="border-r border-rule px-2.5 py-1 font-medium text-ink whitespace-nowrap">
        {fieldConfig.label}
      </span>

      <div ref={operatorRef} className="relative flex h-full items-center border-r border-rule">
        <button
          type="button"
          onClick={() => {
            setOperatorOpen((prev) => !prev);
            setValuesOpen(false);
          }}
          aria-expanded={operatorOpen}
          aria-label={`Operator for ${fieldConfig.label}: ${OPERATOR_LABELS[condition.operator]}`}
          className="flex h-full items-center gap-1 px-2 text-muted transition-colors duration-100 hover:bg-paper-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus whitespace-nowrap"
        >
          <span>{OPERATOR_LABELS[condition.operator]}</span>
          <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
        </button>

        {operatorOpen && (
          <div
            role="menu"
            aria-label={`Select operator for ${fieldConfig.label}`}
            className="absolute left-0 top-full z-40 mt-1.5 w-36 rounded-card border border-rule bg-surface p-1 shadow-lift"
          >
            {(['is-any', 'is-not'] as const).map((op) => {
              const selected = condition.operator === op;
              return (
                <button
                  key={op}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    onUpdate({ ...condition, operator: op });
                    setOperatorOpen(false);
                  }}
                  className="flex w-full items-center justify-between rounded-input px-2.5 py-1.5 text-left text-xs text-ink transition-colors duration-100 hover:bg-paper-2"
                >
                  <span>{OPERATOR_LABELS[op]}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div ref={valuesRef} className="relative flex h-full items-center">
        <button
          type="button"
          onClick={() => {
            setValuesOpen((prev) => !prev);
            setOperatorOpen(false);
          }}
          aria-expanded={valuesOpen}
          aria-label={`Selected values for ${fieldConfig.label}: ${summaryText}`}
          className={`flex h-full items-center gap-1.5 px-2.5 font-medium transition-colors duration-100 hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus whitespace-nowrap ${
            condition.values.length === 0 ? 'text-muted' : 'text-accent'
          }`}
        >
          <span className="max-w-[140px] truncate">{summaryText}</span>
          <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
        </button>

        {valuesOpen && (
          <div
            role="dialog"
            aria-label={`Filter ${fieldConfig.label} values`}
            className="absolute left-0 top-full z-40 mt-1.5 w-64 rounded-card border border-rule bg-surface p-2 shadow-lift"
          >
            {fieldConfig.searchable !== false && fieldConfig.options.length > 5 && (
              <div className="mb-2 relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted"
                  aria-hidden="true"
                />
                <input
                  ref={optionSearchRef}
                  type="search"
                  value={optionQuery}
                  onChange={(e) => setOptionQuery(e.target.value)}
                  placeholder={`Search ${fieldConfig.label.toLowerCase()}...`}
                  aria-label={`Search ${fieldConfig.label} options`}
                  className="h-8 w-full rounded-input border border-rule bg-paper pl-7 pr-2 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
                />
              </div>
            )}

            <div className="max-h-52 space-y-0.5 overflow-y-auto">
              {filteredOptions.length === 0 ? (
                <p className="py-3 text-center text-xs text-muted">No matching options</p>
              ) : (
                filteredOptions.map((option) => {
                  const checked = condition.values.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => toggleValue(option.value)}
                      className="flex w-full items-center justify-between gap-2 rounded-input px-2 py-1.5 text-left text-xs text-ink transition-colors duration-100 hover:bg-paper-2 focus-visible:bg-paper-2 focus-visible:outline-none"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors duration-100 ${
                            checked
                              ? 'border-accent bg-accent text-accent-ink'
                              : 'border-muted/60 bg-paper'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
                        </span>
                        <span className="truncate font-medium">{option.label}</span>
                      </span>
                      {option.meta && (
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted">
                          {option.meta}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            <div className="mt-2 flex items-center justify-between border-t border-rule pt-2 text-[11px]">
              <span className="font-mono tabular-nums text-muted">
                {condition.values.length} selected
              </span>
              <div className="flex items-center gap-2">
                {condition.values.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ ...condition, values: [] })}
                    className="font-medium text-muted hover:text-ink"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setValuesOpen(false);
                    setOptionQuery('');
                  }}
                  className="rounded-input bg-paper-2 px-2 py-1 font-medium text-ink hover:bg-paper-3"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${fieldConfig.label} filter`}
        className="flex h-full items-center justify-center border-l border-rule px-2 text-muted transition-colors duration-100 hover:bg-paper-2 hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function SmartFilterBuilder<K extends string>({
  fields,
  filters,
  onFiltersChange,
  logic,
  onLogicChange,
  resultsCount,
  totalCount,
  unitLabel = 'results',
  className = '',
}: SmartFilterBuilderProps<K>) {
  const [newlyAddedId, setNewlyAddedId] = useState<string | null>(null);

  const existingFields = useMemo(
    () => new Set(filters.map((f) => f.field)),
    [filters],
  );

  const handleAddField = (field: FilterFieldConfig<K>) => {
    const newId = `${field.key}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextFilter: SmartFilterCondition<K> = {
      id: newId,
      field: field.key,
      operator: 'is-any',
      values: [],
    };
    setNewlyAddedId(newId);
    onFiltersChange((prev) => [...prev, nextFilter]);
  };

  const handleUpdateFilter = (updated: SmartFilterCondition<K>) => {
    onFiltersChange((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
  };

  const handleRemoveFilter = (id: string) => {
    onFiltersChange((prev) => prev.filter((f) => f.id !== id));
  };

  const activeConditionCount = filters.filter((f) => f.values.length > 0).length;

  return (
    <div
      className={`rounded-card border border-rule bg-surface px-3.5 py-2.5 ${className}`}
      role="region"
      aria-label="Table filters"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted whitespace-nowrap">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Filters
          </span>

          <AddFilterMenu
            fields={fields}
            existingFields={existingFields}
            onSelectField={handleAddField}
          />

          {filters.length > 1 && (
            <button
              type="button"
              onClick={() => onLogicChange(logic === 'and' ? 'or' : 'and')}
              title="Toggle how multiple filters combine"
              className="inline-flex h-8 items-center gap-1 rounded-input border border-rule bg-paper-2 px-2.5 text-xs font-medium text-ink transition-colors duration-150 hover:border-muted/60 hover:bg-paper-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus whitespace-nowrap"
            >
              <span className="text-muted">Match:</span>
              <span>{logic === 'and' ? 'All (AND)' : 'Any (OR)'}</span>
            </button>
          )}

          {filters.map((condition) => {
            const config = fields.find((f) => f.key === condition.field);
            if (!config) return null;
            return (
              <FilterTokenChip
                key={condition.id}
                condition={condition}
                fieldConfig={config}
                defaultOpen={condition.id === newlyAddedId}
                onOpened={() => {
                  if (newlyAddedId === condition.id) setNewlyAddedId(null);
                }}
                onUpdate={handleUpdateFilter}
                onRemove={() => handleRemoveFilter(condition.id)}
              />
            );
          })}

          {filters.length > 0 && (
            <button
              type="button"
              onClick={() => onFiltersChange([])}
              className="inline-flex h-8 items-center px-2 text-xs font-medium text-muted transition-colors duration-150 hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus whitespace-nowrap"
            >
              Clear all
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-muted" aria-live="polite">
          {activeConditionCount > 0 ? (
            <span className="font-mono tabular-nums text-ink">
              {resultsCount} of {totalCount} {unitLabel}
            </span>
          ) : (
            <span className="font-mono tabular-nums">
              {totalCount} {unitLabel}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
