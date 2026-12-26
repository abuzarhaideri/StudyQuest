import { studyDataToCsv } from '@/lib/calculations/csvExport';
import { todayLocal } from '@/lib/db';
import { loadStudyData } from './loadStudyData';

/**
 * Downloads the whole study history as one CSV file, generated in the browser
 * (7.3, 7.4). The columns are documented in lib/calculations/csvExport.ts. Rejects
 * when the local database cannot be read.
 */
export async function exportStudyData(): Promise<void> {
  const csv = studyDataToCsv(await loadStudyData());

  // Excel only recognises UTF-8 with a byte order mark.
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `studyquest-export-${todayLocal()}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari cancels the download if the URL is revoked right away.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
