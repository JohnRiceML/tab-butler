/**
 * Two X tabs share one saved ideas queue. A tab that is mid-edit cannot adopt the other tab's
 * version, so it folds in only the ideas it has never seen. Without this its next save would
 * silently erase them. Ideas this tab already knew about (and may have deleted) stay as they are.
 */
export function addUnseenIdeas<T extends { id: string }>(ours: T[], incoming: T[], known: ReadonlySet<string>): T[] {
  const present = new Set(ours.map((idea) => idea.id));
  const added = incoming.filter((idea) => !present.has(idea.id) && !known.has(idea.id));
  return added.length ? [...added, ...ours] : ours;
}
