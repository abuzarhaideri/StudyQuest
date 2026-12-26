import type { LucideIcon } from 'lucide-react';
import { RADIO_FOCUS } from '@/components/ui/fieldStyles';

interface ChoiceGroupProps<T extends string | number> {
  legend: string;
  name: string;
  options: readonly { value: T; label: string; icon?: LucideIcon }[];
  /** Null while the saved value is still loading. */
  value: T | null;
  onChange: (value: T) => void;
}

/** Radio buttons drawn as one row with the choice raised. */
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
      <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
        {options.map(({ value: option, label, icon: Icon }) => (
          <label
            key={option}
            className={`flex min-h-11 min-w-16 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground has-[:checked]:bg-card has-[:checked]:font-semibold has-[:checked]:text-foreground forced-colors:has-[:checked]:border-2 lg:min-h-9 ${RADIO_FOCUS}`}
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
