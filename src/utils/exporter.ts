import { Batch, ExportFormat } from '../types/batch';
import { formatDuration } from '../data/sampleData';

export function generateBatchExport(batch: Batch, format: ExportFormat): {
  content: string;
  filename: string;
  mimeType: string;
} {
  const safeBase =
    batch.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'batch';

  const flatLectures = batch.subjects.flatMap((subj) =>
    subj.chapters.flatMap((ch) =>
      ch.lectures.map((lec) => ({
        subject: subj.name,
        chapter: ch.title,
        ...lec,
      }))
    )
  );

  switch (format) {
    case 'm3u': {
      const lines = ['#EXTM3U', `#PLAYLIST:${batch.title}`];
      for (const lec of flatLectures) {
        lines.push(`#EXTINF:${lec.durationSec},${lec.subject} - ${lec.title}`);
        lines.push(lec.streamUrl);
      }
      return {
        content: lines.join('\n'),
        filename: `${safeBase}.m3u8`,
        mimeType: 'audio/x-mpegurl',
      };
    }

    case 'json': {
      const payload = {
        exportedAt: new Date().toISOString(),
        batch: {
          id: batch.id,
          title: batch.title,
          exam: batch.exam,
          level: batch.level,
          lectures: flatLectures,
        },
      };
      return {
        content: JSON.stringify(payload, null, 2),
        filename: `${safeBase}.json`,
        mimeType: 'application/json',
      };
    }

    case 'csv': {
      const escapeCsv = (val: string | number) => {
        const str = String(val ?? '');
        if (/[",\n]/.test(str)) {
          return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
      };
      const header = ['Subject', 'Chapter', 'Index', 'Title', 'Instructor', 'Duration', 'Stream URL'].join(',');
      const rows = flatLectures.map((l) =>
        [
          escapeCsv(l.subject),
          escapeCsv(l.chapter),
          l.index,
          escapeCsv(l.title),
          escapeCsv(l.instructor),
          escapeCsv(formatDuration(l.durationSec)),
          escapeCsv(l.streamUrl),
        ].join(',')
      );
      return {
        content: [header, ...rows].join('\n'),
        filename: `${safeBase}.csv`,
        mimeType: 'text/csv;charset=utf-8',
      };
    }

    case 'markdown': {
      const lines = [
        `# ${batch.title}`,
        '',
        `- **Exam:** ${batch.exam} · ${batch.level}`,
        `- **Language:** ${batch.language}`,
        `- **Total Lectures:** ${flatLectures.length}`,
        '',
        '| Subject | Chapter | Lecture | Duration | Stream |',
        '|---|---|---|---|---|',
      ];
      for (const l of flatLectures) {
        lines.push(
          `| ${l.subject} | ${l.chapter} | ${l.title} | ${formatDuration(l.durationSec)} | [Link](${l.streamUrl}) |`
        );
      }
      return {
        content: lines.join('\n'),
        filename: `${safeBase}.md`,
        mimeType: 'text/markdown;charset=utf-8',
      };
    }

    case 'txt':
    default: {
      return {
        content: flatLectures.map((l) => l.streamUrl).join('\n'),
        filename: `${safeBase}-links.txt`,
        mimeType: 'text/plain;charset=utf-8',
      };
    }
  }
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
