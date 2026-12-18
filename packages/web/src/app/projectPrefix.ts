export interface ProjectPrefixCandidate {
  id: string;
  name: string;
  matchKeywords?: string[];
  isSystem?: boolean;
  status?: string;
}

export interface ProjectPrefixMatch {
  projectId: string;
  /** Title with the project prefix and separator removed. */
  title: string;
}

const SEPARATOR = /^\s*[-–—:|/]\s+/;

/**
 * Splits a leading `Project - Title` (also `–`, `—`, `:`, `|`, `/`) off a new block title.
 * Prefixes match a Project's name or any of its `matchKeywords` case-insensitively; the
 * longest prefix wins. A separator is required so `Accenture call prep` stays untouched.
 */
export function parseProjectPrefix(
  input: string,
  projects: readonly ProjectPrefixCandidate[],
): ProjectPrefixMatch | null {
  const text = input.trim();
  if (!text) return null;
  const lower = text.toLowerCase();

  let best: { projectId: string; length: number; rest: string } | null = null;
  for (const project of projects) {
    if (project.isSystem || project.status === 'archived') continue;
    const prefixes = [project.name, ...(project.matchKeywords ?? [])]
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    for (const prefix of prefixes) {
      if (best && prefix.length <= best.length) continue;
      if (!lower.startsWith(prefix.toLowerCase())) continue;
      const after = text.slice(prefix.length);
      const sep = SEPARATOR.exec(after);
      if (!sep) continue;
      const rest = after.slice(sep[0].length).trim();
      if (!rest) continue;
      best = { projectId: project.id, length: prefix.length, rest };
    }
  }

  return best ? { projectId: best.projectId, title: best.rest } : null;
}
