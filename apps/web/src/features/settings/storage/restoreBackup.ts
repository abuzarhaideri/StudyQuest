import type { StudyQuestDatabase } from '../../../lib/db/db';
import type { Exam, StudySession, Subject, Topic } from '../../../lib/db/schema';
import { sameName } from '../../../lib/db/subjects';
import { computeSyncEntries } from '../../../lib/calculations/syncSummary';
import type { Backup } from './parseBackup';

export interface RestoreResult {
  /** Records added to this device. */
  subjects: number;
  topics: number;
  sessions: number;
  exams: number;
  /** Records of the backup that this device already had. */
  alreadyHere: number;
  /** Topics without a subject, which cannot be shown anywhere. */
  leftOut: number;
}

/**
 * Adds what this device does not have yet, in one transaction. Nothing on the device is
 * changed or deleted: a record that exists in both places stays as it is here. Subjects
 * and topics also count as the same when their names match (4.2), and everything that
 * belonged to them in the backup is attached to the existing one.
 *
 * A running timer is not restored: its end has long passed, so it would at once become
 * a session that the original device has saved as well.
 */
export async function restoreBackup(
  db: StudyQuestDatabase,
  backup: Backup,
): Promise<RestoreResult> {
  return db.transaction('rw', db.tables, async () => {
    const [subjects, topics, sessions, examIds, queuedDays, hasPreferences] =
      await Promise.all([
        db.subjects.toArray(),
        db.topics.toArray(),
        db.sessions.toArray(),
        db.exams.toCollection().primaryKeys(),
        db.syncQueue.toCollection().primaryKeys(),
        db.preferences.count(),
      ]);
    let leftOut = 0;

    // Id in the backup -> the record that stands for it on this device.
    const subjectOf = new Map(subjects.map((subject) => [subject.id, subject]));
    const newSubjects: Subject[] = [];
    for (const subject of backup.subjects) {
      if (subjectOf.has(subject.id)) continue;
      const match = [...subjects, ...newSubjects].find((s) =>
        sameName(s.name, subject.name),
      );
      if (!match) newSubjects.push(subject);
      subjectOf.set(subject.id, match ?? subject);
    }

    const topicOf = new Map(topics.map((topic) => [topic.id, topic]));
    const newTopics: Topic[] = [];
    for (const record of backup.topics) {
      if (topicOf.has(record.id)) continue;
      const subject = subjectOf.get(record.subjectId);
      if (!subject) {
        leftOut++;
        continue;
      }
      const topic = { ...record, subjectId: subject.id };
      const match = [...topics, ...newTopics].find(
        (t) => t.subjectId === topic.subjectId && sameName(t.name, topic.name),
      );
      if (!match) newTopics.push(topic);
      topicOf.set(record.id, match ?? topic);
    }

    // A name is only kept on the record itself while there is nothing to link to (4.10).
    const subjectLink = (record: StudySession | Exam) => {
      const subject = record.subjectId === null ? null : subjectOf.get(record.subjectId);
      return subject
        ? { subjectId: subject.id, subjectNameSnapshot: null }
        : { subjectId: null, subjectNameSnapshot: record.subjectNameSnapshot };
    };

    const sessionIds = new Set(sessions.map((session) => session.id));
    const newSessions: StudySession[] = [];
    for (const record of backup.sessions) {
      if (sessionIds.has(record.id)) continue;
      sessionIds.add(record.id);
      const link = subjectLink(record);
      const topic = record.topicId === null ? undefined : topicOf.get(record.topicId);
      const linked = topic !== undefined && topic.subjectId === link.subjectId;
      newSessions.push({
        ...record,
        ...link,
        topicId: linked ? topic.id : null,
        topicNameSnapshot: linked ? null : (topic?.name ?? record.topicNameSnapshot),
      });
    }

    const knownExams = new Set(examIds);
    const newExams: Exam[] = [];
    for (const record of backup.exams) {
      if (knownExams.has(record.id)) continue;
      knownExams.add(record.id);
      newExams.push({ ...record, ...subjectLink(record) });
    }

    // What was already sent is only taken over for days whose total is the same here.
    // Any other day would be sent again as a correction, and one without its sessions,
    // as in a damaged backup, as 0 minutes: that would erase the online score.
    const queued = new Set(queuedDays);
    const totals = new Map(
      computeSyncEntries([...sessions, ...newSessions]).map((entry) => [
        entry.day,
        entry,
      ]),
    );
    const delivered = backup.syncQueue.filter((record) => {
      const total = totals.get(record.dayLocal);
      return (
        !queued.has(record.id) &&
        total?.minutes === record.minutes &&
        total.tz === record.tz
      );
    });

    await db.subjects.bulkAdd(newSubjects);
    await db.topics.bulkAdd(newTopics);
    await db.sessions.bulkAdd(newSessions);
    await db.exams.bulkAdd(newExams);
    await db.syncQueue.bulkPut(delivered);
    if (backup.preferences && hasPreferences === 0) {
      await db.preferences.add(backup.preferences);
    }

    const added = {
      subjects: newSubjects.length,
      topics: newTopics.length,
      sessions: newSessions.length,
      exams: newExams.length,
    };
    const inBackup =
      backup.subjects.length +
      backup.topics.length +
      backup.sessions.length +
      backup.exams.length;
    const addedCount = added.subjects + added.topics + added.sessions + added.exams;
    return { ...added, alreadyHere: inBackup - addedCount - leftOut, leftOut };
  });
}
