// Stands in for node:crypto in the browser. The checks only use the digest to
// tell whether two texts are equal, so the text itself is as good as its hash.
export function createHash(_algorithm: string) {
  let text = "";
  const hash = {
    update(part: string, _encoding?: string) {
      text += part;
      return hash;
    },
    digest: (_encoding?: string) => text,
  };
  return hash;
}
