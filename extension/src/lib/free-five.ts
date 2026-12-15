import { dayKeyLocal as dayKeyOf } from "./learn-stats";

export type FreePost = { author: string; id: string; note: string; done: boolean };
export type FreeList = { day: string; posts: FreePost[]; favorites: string[] };
const authorName = /^[a-z0-9_]{1,15}$/i;
const validId = /^[1-9]\d{0,19}$/;
const limit = 50;

/** Only canonical public post URLs can land in the UI. No fetch, tracking parameters, or redirect. */
export function parseFreeLink(value: string): FreePost | undefined {
  const match = /^(?:https:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/([1-9]\d{0,19})(?:\/(?:photo|video)\/\d+)?\/?(?:[?#][^\s]*)?(?:\s+(.+))?$/i.exec(value.trim());
  if (!match || match[1].toLowerCase() === "i") return;
  return { author: match[1], id: match[2], note: (match[3] || "").slice(0, 240), done: false };
}

export function freeList(raw?: unknown, now = Date.now()): FreeList {
  const stored = raw as Partial<FreeList> | undefined;
  const day = dayKeyOf(now);
  const favorites = Array.isArray(stored?.favorites) ? [...new Set(stored.favorites.filter(
    a => typeof a === "string" && authorName.test(a)).map(a => a.toLowerCase()))].slice(-200) : [];
  const posts: FreePost[] = [];
  if (stored?.day === day && Array.isArray(stored.posts)) {
    for (const row of stored.posts.slice(0, limit)) {
      if (!row || typeof row.author !== "string" || !authorName.test(row.author) || typeof row.id !== "string" ||
          !validId.test(row.id) || posts.some(p => p.id === row.id)) continue;
      posts.push({ author: row.author, id: row.id, note: typeof row.note === "string" ? row.note.slice(0, 240) : "",
        done: row.done === true && posts.filter(p => p.done).length < 5 });
    }
  }
  return { day, posts, favorites };
}

export function addFreePosts(list: FreeList, lines: string) {
  let added = 0, duplicates = 0;
  const rejected: string[] = [];
  for (const line of lines.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const post = parseFreeLink(line);
    if (post && list.posts.some(p => p.id === post.id)) { duplicates++; continue; }
    if (!post || list.posts.length >= limit) { rejected.push(line); continue; }
    list.posts.push(post);
    added++;
  }
  return { added, duplicates, rejected };
}

/** Stars signal repeat commenters the person knows. Within a tier, newer X IDs come first. */
export function freePicks(list: FreeList) {
  const done = list.posts.filter(p => p.done);
  const authors = new Set(done.map(p => p.author.toLowerCase()));
  const priority = (p: FreePost) => Number(list.favorites.includes(p.author.toLowerCase()));
  const queue = list.posts.filter(p => !p.done).sort((a,b) => priority(b) - priority(a)
    || b.id.length - a.id.length || b.id.localeCompare(a.id));
  const picks: FreePost[] = [];
  for (const p of queue) {
    if (done.length + picks.length >= 5) break;
    if (authors.has(p.author.toLowerCase())) continue;
    authors.add(p.author.toLowerCase());
    picks.push(p);
  }
  return { picks, done, waiting: queue.length - picks.length };
}

export function toggleFavorite(list: FreeList, author: string) {
  const name = author.toLowerCase();
  if (list.favorites.includes(name)) list.favorites = list.favorites.filter(a => a !== name);
  else list.favorites = [...list.favorites, name].slice(-200);
}
