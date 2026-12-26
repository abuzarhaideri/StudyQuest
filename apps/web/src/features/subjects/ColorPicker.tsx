import { RADIO_FOCUS } from '@/components/ui/fieldStyles';

/** Calm enough to sit beside the theme's own colours, and visible on both themes. */
const COLORS = [
  { name: 'Blue', hex: '#4f8cc9' },
  { name: 'Teal', hex: '#3b9c96' },
  { name: 'Green', hex: '#5f9f5b' },
  { name: 'Amber', hex: '#b98a2e' },
  { name: 'Red', hex: '#d0675a' },
  { name: 'Pink', hex: '#c76b9b' },
  { name: 'Purple', hex: '#8f7bc9' },
] as const;

interface ColorPickerProps {
  /** Unique radio-group name on the page. */
  name: string;
  value: string | null;
  /** What the subject looks like without a choice. */
  automatic: string;
  onChange: (color: string | null) => void;
}

/** Optional subject color (4.1) as a keyboard-operable radio group. */
export function ColorPicker({ name, value, automatic, onChange }: ColorPickerProps) {
  const options: ReadonlyArray<{ name: string; hex: string | null }> = [
    { name: 'Automatic', hex: null },
    ...COLORS,
    // A stored color outside the palette stays selectable.
    ...(value !== null && !COLORS.some((c) => c.hex === value.toLowerCase())
      ? [{ name: 'Current color', hex: value }]
      : []),
  ];

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">
        Color <span className="font-normal text-muted-foreground">(optional)</span>
      </legend>
      <div className="-ml-1 flex flex-wrap gap-1">
        {options.map((option) => (
          <label
            key={option.name}
            title={option.name}
            className={`flex cursor-pointer items-center gap-2 rounded-full border-2 border-transparent p-1 text-sm text-muted-foreground has-[:checked]:border-foreground has-[:checked]:text-foreground ${RADIO_FOCUS}`}
          >
            <input
              type="radio"
              name={name}
              checked={
                (value?.toLowerCase() ?? null) === (option.hex?.toLowerCase() ?? null)
              }
              onChange={() => onChange(option.hex)}
              aria-label={option.name}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className="h-7 w-7 rounded-full forced-color-adjust-none lg:h-5 lg:w-5"
              style={{ backgroundColor: option.hex ?? automatic }}
            />
            {option.hex === null && (
              <span aria-hidden="true" className="pr-2">
                Automatic
              </span>
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
