// A program's price row says whether its term is open. The data may use English or Persian words
// (the owner imported a Persian version), so both are accepted everywhere.
const OPEN = new Set(['Available', 'باز']);
export const isOpenAvailability = (v: unknown): boolean => typeof v === 'string' && OPEN.has(v);
