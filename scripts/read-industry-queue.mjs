import fs from 'node:fs';
import path from 'node:path';

export function readIndustryQueue(directory) {
  const items = [];
  for (const file of fs.readdirSync(directory).sort()) {
    if (!file.endsWith('.json')) continue;
    const raw = fs.readFileSync(path.join(directory, file), 'utf8');
    try {
      const draft = JSON.parse(raw);
      if (!draft?.article?.slug) throw new Error('Missing article slug');
      items.push({ ...draft, file });
    } catch {
      console.warn('::warning::Invalid industry draft skipped: ' + file);
    }
  }
  return items;
}
