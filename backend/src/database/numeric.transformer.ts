/** Postgres returns decimals as text; amounts must reach the code as numbers. */
export const numeric = {
  to: (value?: number | null) => value,
  from: (value?: string | null) => (value === null || value === undefined ? value : Number(value)),
};
