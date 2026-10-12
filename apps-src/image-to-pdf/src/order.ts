// Page order (CLAUDE.md core requirement 3): "..._01.tif" is page 1, "..._02.tif" page 2, etc.

/** Trailing page number in a filename, e.g. "Booth_Wall_03.tif" → 3. */
export function pageNumberOf(name: string): number | null {
  const stem = name.replace(/\.[^.]+$/, "");
  const m = /(?:^|[_\-\s.])(\d+)$/.exec(stem) ?? /(\d+)$/.exec(stem);
  return m ? Number(m[1]) : null;
}

export function sortByPageNumber<T extends { file: File }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const na = pageNumberOf(a.file.name), nb = pageNumberOf(b.file.name);
    if (na !== null && nb !== null && na !== nb) return na - nb;
    if (na !== null && nb === null) return -1;
    if (na === null && nb !== null) return 1;
    return a.file.name.localeCompare(b.file.name, undefined, { numeric: true });
  });
}

/** Common filename prefix, used as the default PDF title ("Booth_Wall_01/02" → "Booth_Wall"). */
export function commonTitle(names: string[]): string {
  if (!names.length) return "wall";
  const stems = names.map((n) => n.replace(/\.[^.]+$/, ""));
  let p = stems[0];
  for (const s of stems) while (!s.startsWith(p)) p = p.slice(0, -1);
  p = p.replace(/[_\-\s.]*\d*$/, "").replace(/[_\-\s.]+$/, "");
  return p || stems[0].replace(/[_\-\s.]*\d+$/, "") || "wall";
}
