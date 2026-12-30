/** Turns what a form collected into what the backend expects. */
export const orNull = (value?: string) => value || null;
export const toNumber = (value?: string) => (value ? Number(value) : null);
export const people = (users: { id: string; firstName: string; lastName: string; isActive: boolean }[] = []) =>
  users.filter((u) => u.isActive).map((u) => ({ value: u.id, label: `${u.firstName} ${u.lastName || ''}`.trim() }));
export const choices = (labels: Record<string, string | { label: string }>) =>
  Object.entries(labels).map(([value, l]) => ({ value, label: typeof l === 'string' ? l : l.label }));
