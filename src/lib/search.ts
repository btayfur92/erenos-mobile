/**
 * Uygulama genelinde arama: aranan metin boşluklardan kelimelere bölünür, her kelime alanların birinde
 * (sırası önemsiz, kelimenin bir parçası olarak) geçmelidir. Büyük/küçük harf ve Türkçe karakter
 * duyarsızdır: "çam sak" → "Başakşehir Çam ve Sakura", "cam" → "Çam", "istanbul" → "İSTANBUL".
 */

const FOLD: Record<string, string> = { ç: "c", ş: "s", ğ: "g", ı: "i", ö: "o", ü: "u", â: "a", î: "i", û: "u" };

/** Karşılaştırma için sadeleştirir: küçük harf, Türkçe harfler Latin karşılığına. */
export function fold(v: string | null | undefined): string {
  return (v ?? "")
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // birleşik aksan işaretleri (i̇ gibi)
    .replace(/[çşğıöüâîû]/g, (c) => FOLD[c] ?? c);
}

/** Aranan metni sadeleştirilmiş kelimelere böler. */
export function searchTokens(q: string | null | undefined): string[] {
  return fold(q)
    .split(/[\s,;/]+/)
    .map((t) => t.replace(/[%_()\\*"']/g, ""))
    .filter(Boolean);
}

/** Her kelime verilen alanlardan en az birinde geçiyor mu? Kelime yoksa true. */
export function matchesTokens(tokens: string[], ...fields: (string | null | undefined)[]): boolean {
  if (!tokens.length) return true;
  const hay = fields.map(fold).join("\n");
  return tokens.every((t) => hay.includes(t));
}

/** Kısayol: matchesTokens(searchTokens(q), ...alanlar). */
export function matchesSearch(q: string | null | undefined, ...fields: (string | null | undefined)[]): boolean {
  return matchesTokens(searchTokens(q), ...fields);
}

/**
 * Veritabanında (ilike) bir kelimeyi Türkçe harf farklarına rağmen bulmak için desen.
 * Türkçe karşılığı olan harfler tek karakter jokerine (_) çevrilir; geniş sonuç döner,
 * kesin eleme matchesTokens ile yapılır.
 */
export function ilikePattern(token: string): string {
  return `%${token.replace(/[csgiou]/g, "_")}%`;
}
