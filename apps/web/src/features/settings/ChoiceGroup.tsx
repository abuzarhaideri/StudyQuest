import type { LucideIcon } from 'lucide-react';

interface ChoiceGroupProps<T extends string | number> {
  legend: string;
  name: string;
  options: readonly { value: T; label: string; icon?: LucideIcon }[];
  /** Null while the saved value is still loading. */
  value: T | null;
  onChange: (value: T) => void;
}

/** Radio buttons drawn as a row of tiles. */
export function ChoiceGroup<T extends string | number>({
  legend,
  name,
  options,
  value,
  onChange,
}: ChoiceGroupProps<T>) {
  return (
    <fieldset disabled={value === null}>
      <legend className="sr-only">{legend}</legend>
      <div className="flex flex-wrap gap-2 sm:gap-3">
        {options.map(({ value: option, label, icon: Icon }) => (
          <label
            key={option}
            className="flex min-h-11 min-w-16 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border px-2 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:text-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary sm:flex-none sm:px-5"
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="sr-only"
            />
            {Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
