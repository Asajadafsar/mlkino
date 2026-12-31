/** Legacy shared file links resolve only to the existing public detail route. */
export function legacyPropertyPath(detail: unknown): string | null {
  return typeof detail === 'string' && /^[1-9][0-9]*$/.test(detail)
    ? `/property/${detail}` : null;
}
