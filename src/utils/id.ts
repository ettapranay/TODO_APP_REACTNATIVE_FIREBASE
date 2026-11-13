// Short client-generated ids for embedded list items (checklist items, subtasks). Unique enough within one document.
export function newId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
