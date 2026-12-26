'use client';

const COLORS = [
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Teal', hex: '#14b8a6' },
  { name: 'Green', hex: '#22c55e' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Red', hex: '#ef4444' },
  { name: 'Pink', hex: '#ec4899' },
  { name: 'Purple', hex: '#8b5cf6' },
] as const;

interface ColorPickerProps {
  /** Unique radio-group name on the page. */
  name: string;
  value: string | null;
  onChange: (color: string | null) => void;
}

/** Optional subject color (4.1) as a keyboard-operable radio group. */
export function ColorPicker({ name, value, onChange }: ColorPickerProps) {
  const options: ReadonlyArray<{ name: string; hex: string | null }> = [
    { name: 'No color', hex: null },
    ...COLORS,
    // A stored color outside the palette stays selectable.
    ...(value !== null && !COLORS.some((c) => c.hex === value.toLowerCase())
      ? [{ name: 'Current color', hex: value }]
      : []),
  ];

  return (
    <fieldset>
      <legend className="mb-1 text-xs text-muted-foreground">Color (optional)</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.name}
            title={option.name}
            className="cursor-pointer rounded-full border-2 border-transparent p-0.5 focus-within:ring-2 focus-within:ring-primary has-[:checked]:border-foreground"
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
              className="flex h-5 w-5 items-center justify-center rounded-full text-xs text-muted-foreground"
              style={{ backgroundColor: option.hex ?? 'var(--color-muted)' }}
            >
              {option.hex === null ? '×' : ''}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
