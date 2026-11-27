import { ChevronDown, X } from 'lucide-react';
import { KeyboardEvent, useEffect, useId, useState } from 'react';
import { Choice, queryPath, useData, useSearchQuery } from './api';
import { useWorkspace } from './context';

interface PickerProps<T extends Choice> {
  label: string;
  path: string;
  value: T | null;
  onChange: (option: T | null) => void;
  placeholder?: string;
  disabled?: boolean;
  compact?: boolean;
}

export function WorkspaceAreaFilter({ onChange }: { onChange?: () => void }) {
  const { selectedArea, setSelectedArea } = useWorkspace();
  return <RemotePicker compact label="Área de trabajo" placeholder="Todas las áreas" path="/areas/options"
    value={selectedArea} onChange={area => { setSelectedArea(area); onChange?.(); }} />;
}

export function RemotePicker<T extends Choice>({
  label, path, value, onChange, placeholder = 'Escribe para buscar', disabled = false, compact,
}: PickerProps<T>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [active, setActive] = useState(-1);
  const q = useSearchQuery(text);
  const enabled = open && !disabled;
  const endpoint = enabled && q !== null ? path + (q ? (path.includes('?') ? '&' : '?') + new URLSearchParams({ q }) : '') : null;
  const load = useData<T[]>(endpoint);
  const options = load.data ?? [];
  const activeId = options[active] ? id + '-' + options[active].id : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function reveal() {
    if (open || disabled) return;
    setText('');
    setActive(-1);
    setOpen(true);
  }

  function choose(option: T | null) {
    onChange(option);
    setOpen(false);
    setText('');
    setActive(-1);
  }

  function keyboard(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape' && enabled) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!enabled) reveal();
      else if (options.length) setActive(Math.min(options.length - 1, Math.max(0, active + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && enabled) {
      event.preventDefault();
      const option = options[Math.max(0, active)];
      if (option) choose(option);
    }
  }

  return <div className={`remote-picker${compact ? ' remote-picker-compact' : ''}`}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <label className={compact ? 'sr-only' : 'picker-label'} htmlFor={id}>{label}</label>
    <div className="picker-input">
      <input id={id} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={enabled}
        aria-controls={enabled ? id + '-list' : undefined}
        aria-activedescendant={enabled ? activeId : undefined}
        disabled={disabled} value={enabled ? text : value?.label ?? ''} placeholder={placeholder}
        maxLength={200} onFocus={reveal} onClick={reveal} onKeyDown={keyboard} onChange={event => {
          setOpen(true); setText(event.target.value); setActive(-1);
        }} />
      {value && !disabled ? <button type="button" className="picker-clear" aria-label={`Quitar ${label}`}
        onClick={() => choose(null)}><X size={16} /></button> : <ChevronDown size={16} aria-hidden="true" />}
    </div>
    {enabled && <div className="picker-popup">
      <ul id={id + '-list'} role="listbox" aria-label={label}>
        {options.map((option, index) => <li key={option.id} id={id + '-' + option.id} role="option"
          aria-selected={value?.id === option.id} className={index === active ? 'active' : undefined}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
          {option.label}{option.description && <small>{option.description}</small>}
        </li>)}
      </ul>
      {!options.length && <p role={load.error ? 'alert' : 'status'}>
        {load.error ?? (q === null || load.loading ? 'Buscando…' : 'No se encontraron coincidencias.')}
      </p>}
    </div>}
  </div>;
}

export const assetOptions = (purpose: 'ticket' | 'loan' | 'cost', area: string | number | undefined) =>
  queryPath('/assets/options', { purpose, area });
export const warehouseOptions = (kind: 'equipment' | 'supplies', area: string | number | undefined) =>
  queryPath('/warehouses/options', { kind, area });
