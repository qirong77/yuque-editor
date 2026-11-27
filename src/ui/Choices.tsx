import { useId, type ReactNode } from 'react';
import YuqueIcon from './YuqueIcon';
import './controls.css';

type Choice<T> = { value: T; label: string; icon?: ReactNode };
type GroupProps<T> = {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly Choice<T>[];
  variant?: 'segments' | 'icons';
};

export function ChoiceGroup<T extends string | number>({ label, value, onChange, options, variant = 'segments' }: GroupProps<T>) {
  const labelId = useId();
  const selected = options.findIndex(option => option.value === value);
  return <div className={`ui-choices ui-choices-${variant}`}>
    <span className="ui-choices-label" id={labelId}>{label}</span>
    <div className="ui-choices-options" role="radiogroup" aria-labelledby={labelId}>
      {options.map((option, index) => <button type="button" key={option.value} role="radio" className="ui-choice"
        aria-checked={index === selected} aria-label={option.label} tabIndex={index === Math.max(0, selected) ? 0 : -1}
        data-tooltip={variant === 'icons' ? option.label : undefined}
        onClick={() => onChange(option.value)} onKeyDown={event => {
          let next: number;
          switch (event.key) {
            case 'ArrowLeft': case 'ArrowUp': next = (index - 1 + options.length) % options.length; break;
            case 'ArrowRight': case 'ArrowDown': next = (index + 1) % options.length; break;
            case 'Home': next = 0; break;
            case 'End': next = options.length - 1; break;
            default: return;
          }
          event.preventDefault();
          (event.currentTarget.parentElement?.children[next] as HTMLElement)?.focus({ preventScroll: true });
          onChange(options[next].value);
        }}>{option.icon ?? option.label}</button>)}
    </div>
  </div>;
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" role="checkbox" className="ui-checkbox" aria-checked={checked} onClick={() => onChange(!checked)}>
    <span className="ui-checkbox-box" aria-hidden="true">{checked && <YuqueIcon name="check" size={12} />}</span>{label}
  </button>;
}
