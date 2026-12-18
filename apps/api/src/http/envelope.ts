export interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}
export const ok = <T>(data: T, meta?: Record<string, unknown>): Envelope<T> => (meta ? { data, meta } : { data });
