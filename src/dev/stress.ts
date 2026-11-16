// Development-only scale test: creates many notes through the normal local repository, measures local search, and cleans up.
import {notesRepository} from '../repositories';
import {searchService} from '../services/search/searchService';
import {search} from '../utils/search';
import {syncRuntime} from '../sync/runtime';

const PREFIX = 'Stress note ';
const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima', 'mike', 'november'];

const now = () => Date.now();

export async function createStressNotes(count = 300): Promise<string> {
  const t0 = now();
  for (let i = 0; i < count; i++) {
    const a = WORDS[i % WORDS.length];
    const b = WORDS[(i * 7 + 3) % WORDS.length];
    await notesRepository.create({title: `${PREFIX}${i} ${a}`, content: `Body of stress note ${i}: ${a} ${b} ${'lorem ipsum dolor sit amet '.repeat(5)}`, contentFormat: 'plain', tags: [a]});
  }
  return `created ${count} notes locally in ${now() - t0} ms`;
}

export async function measureStress(): Promise<string> {
  const t0 = now();
  const corpus = await searchService.loadCorpus(true);
  const tLoad = now() - t0;
  const t1 = now();
  const hits = search(corpus.docs, 'stress alpha', {});
  const tSearch = now() - t1;
  const t2 = now();
  const page = await notesRepository.listActive('updatedAt', {pageSize: 30});
  const tList = now() - t2;
  return `corpus ${corpus.docs.length} docs loaded in ${tLoad} ms; search "stress alpha" -> ${hits.length} hits in ${tSearch} ms; first list page (${page.items.length}) in ${tList} ms`;
}

export async function deleteStressNotes(): Promise<string> {
  const t0 = now();
  const all = await notesRepository.listEverything();
  const mine = all.filter(n => n.title.startsWith(PREFIX));
  for (const n of mine) {
    await notesRepository.softDelete(n.id, n.version);
  }
  let removed = 0; // purge in rounds of up to 100 (the trash is read a page at a time)
  for (let round = 0; round < 10; round++) {
    const page = await notesRepository.listTrashed({pageSize: 100});
    const ids = page.items.filter(n => n.title.startsWith(PREFIX)).map(n => n.id);
    if (!ids.length) break;
    await notesRepository.hardDeleteMany(ids);
    removed += ids.length;
  }
  void syncRuntime.syncNow();
  return `trashed ${mine.length}, deleted ${removed} locally in ${now() - t0} ms (sync uploads the deletions)`;
}
