const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Id ordinabile nel tempo (formato ULID): 10 caratteri di tempo + 16 casuali. */
export function newId(now = Date.now()): string {
  let time = "";
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let rand = "";
  for (const b of bytes) rand += ALPHABET[b % 32];
  return time + rand;
}

export function shortId(): string {
  return newId().slice(-10);
}
