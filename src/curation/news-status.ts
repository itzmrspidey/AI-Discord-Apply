// Keep status constants in application code because Prisma's SQLite connector
// stores these values as strings rather than database enums.
export const NewsStatus = {
  DISCOVERED: 'DISCOVERED',
  SCORED: 'SCORED',
  SELECTED: 'SELECTED',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
} as const;
