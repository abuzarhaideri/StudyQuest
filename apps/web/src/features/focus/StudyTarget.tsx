import { FIELD, FIELD_LABEL } from '@/components/ui/fieldStyles';
import type { Subject, Topic } from '@/lib/db/schema';
import { parseFragment, toFragment, type TopicAddress } from '../subjects/topicAddress';

/** One choice of subject and topic; '' is neither. */
export function StudyTarget({
  subjects,
  topics,
  value,
  onChange,
}: {
  subjects: readonly Subject[];
  topics: readonly Topic[];
  value: TopicAddress | null;
  onChange: (value: TopicAddress | null) => void;
}) {
  return (
    <div>
      <label htmlFor="study-target" className={FIELD_LABEL}>
        What to study
      </label>
      <select
        id="study-target"
        value={value ? toFragment(value) : ''}
        onChange={(event) =>
          onChange(event.target.value === '' ? null : parseFragment(event.target.value))
        }
        className={FIELD}
      >
        <option value="">Anything</option>
        {subjects.map(({ id, name }) => {
          const own = topics.filter(({ subjectId }) => subjectId === id);
          return (
            <optgroup key={id} label={name}>
              <option value={id}>{name}, no topic</option>
              {own.map((topic) => (
                <option
                  key={topic.id}
                  value={toFragment({ subjectId: id, topicId: topic.id })}
                >
                  {topic.name}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
    </div>
  );
}
