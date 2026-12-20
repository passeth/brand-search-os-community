// Shared by the app and scripts/treg-measure.ts so both count a brand name the same way.
export function entityAliases(name:string) {
  return [...new Set(name.split(/[·|]/).map(v=>v.trim()).filter(v=>v.length>=2))];
}

export function nameOffsets(text:string,name:string) {
  const found = new Set<number>();
  for (const alias of entityAliases(name)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    // Latin names match whole words, so ACME is not found in "acmeology". Only Latin letters and digits count
    // as part of the word: Korean attaches particles directly ("ACME는"), and that is still the name.
    const pattern = /^[\x00-\x7F]+$/.test(alias) ? `(?<![\\p{Script=Latin}\\p{N}])${escaped}(?![\\p{Script=Latin}\\p{N}])` : escaped;
    for (const match of text.matchAll(new RegExp(pattern,'giu'))) found.add(match.index!);
  }
  return [...found].sort((a,b)=>a-b);
}

export function nameMentioned(text:string,name:string) {return nameOffsets(text,name).length>0;}
