import { CHECKPOINT_KEYS, type Checkpoints } from '@/lib/db/schema';

/** Four short bars, one per checkpoint, for narrow lists. */
export function CheckpointBars({ checkpoints }: { checkpoints: Checkpoints }) {
  const done = CHECKPOINT_KEYS.filter((key) => checkpoints[key]).length;
  return (
    <span className="flex shrink-0 gap-1 forced-color-adjust-none">
      <span className="sr-only">
        , {done} of {CHECKPOINT_KEYS.length} checkpoints done
      </span>
      {CHECKPOINT_KEYS.map((key) => (
        <span
          key={key}
          aria-hidden="true"
          className={`h-1.5 w-[1.125rem] rounded-full ${
            checkpoints[key] ? 'bg-primary' : 'bg-input-border/50'
          }`}
        />
      ))}
    </span>
  );
}
