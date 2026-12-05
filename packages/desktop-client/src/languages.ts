export const languages = import.meta.glob<Record<string, unknown>>(
  ['/locale/*.json', '!/locale/*_old.json'],
  { import: 'default' },
);
