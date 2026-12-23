export const PUBLIC_ORDERINGS = ['newest', 'cheapest', 'expensive'] as const;
export type PublicOrdering = typeof PUBLIC_ORDERINGS[number];

export function readPublicOrdering(params: Pick<URLSearchParams, 'get'>): PublicOrdering {
  const value = params.get('ordering');
  return PUBLIC_ORDERINGS.includes(value as PublicOrdering) ? value as PublicOrdering : 'newest';
}

export function withPublicOrdering(params: {toString(): string}, ordering: PublicOrdering) {
  const next = new URLSearchParams(params.toString());
  next.set('ordering', ordering);
  next.delete('page');
  return next;
}
