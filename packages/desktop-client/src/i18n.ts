import { initReactI18next } from 'react-i18next';

import * as Platform from '@actual-app/core/shared/platform';
import i18n from 'i18next';
import resourcesToBackend from 'i18next-resources-to-backend';

import { languages } from './languages';

export const availableLanguages = Platform.isPlaywright
  ? []
  : Object.keys(languages).map(path => path.split('/')[2].split('.')[0]);

const isLanguageAvailable = (language: string) =>
  Object.hasOwn(languages, `/locale/${language}.json`);

// Fork-only strings are not available in the upstream translations yet.
const forkTranslations: Record<string, Record<string, string>> = {
  de: {
    'Account balance': 'Kontostand',
    'Current account balance': 'Aktueller Kontostand',
    'Budget account balance': 'Kontostand im Budget',
    'Choose which accounts are included in the balance shown on the budget page.':
      'Wähle die Konten, deren Kontostände in der Budgetübersicht zusammengezählt werden.',
    'Select all': 'Alle auswählen',
    Clear: 'Auswahl aufheben',
    'No active accounts available.': 'Keine aktiven Konten vorhanden.',
    'No accounts selected': 'Keine Konten ausgewählt',
    'Loading account balances…': 'Kontostände werden geladen…',
    'The budget changed before the account selection could be saved. Please select the accounts again.':
      'Das Budget wurde gewechselt, bevor die Kontoauswahl gespeichert werden konnte. Bitte wähle die Konten erneut aus.',
    'Roll over overspending to next month':
      'Überziehung ins nächste Monat übertragen',
    'Remove overspending rollover': 'Überziehungs-Rollover entfernen',
    'Overspending rolls over to next month only':
      'Überziehung wird nur ins nächste Monat übertragen',
    'Overspending will roll over to next month only.':
      'Überziehung wird nur ins nächste Monat übertragen.',
    'Overspending rollover removed.': 'Überziehungs-Rollover entfernt.',
    'Accept overspending': 'Überziehung akzeptieren',
    'Undo accepted overspending': 'Akzeptierte Überziehung aufheben',
    'Overspending accepted': 'Überziehung akzeptiert',
    'Overspending accepted for this month.':
      'Überziehung für diesen Monat akzeptiert.',
    'Accepted overspending removed.': 'Akzeptierte Überziehung aufgehoben.',
    'Enable permanent rollover': 'Dauerhaftes Rollover aktivieren',
    'Remove permanent rollover': 'Dauerhaftes Rollover entfernen',
    '{{base}} + {{cover}} overspending rollover = {{total}}':
      '{{base}} + {{cover}} Überziehungs-Rollover = {{total}}',
    '+ {{cover}} overspending rollover = {{total}} total':
      '+ {{cover}} Überziehungs-Rollover = {{total}} gesamt',
  },
};

export const loadLanguage = async (language: string) => {
  if (!isLanguageAvailable(language)) {
    throw new Error(`Unknown locale ${language}`);
  }
  const translations = await languages[`/locale/${language}.json`]();
  return { ...forkTranslations[language], ...translations };
};

void i18n
  .use(initReactI18next)
  .use(resourcesToBackend(loadLanguage))
  .init({
    lng: 'en',

    // allow keys to be phrases having `:`, `.`
    nsSeparator: false,
    keySeparator: false,
    // do not load a fallback
    fallbackLng: false,
    interpolation: {
      escapeValue: false,
    },
    react: {
      transSupportBasicHtmlNodes: false,
    },
  });

const resolveLanguage = (language: string) => {
  // English is always available since we use natural-language keys.
  if (language === 'en') return 'en';

  if (isLanguageAvailable(language)) return language;

  const lowercaseLanguage = language.toLowerCase();
  if (lowercaseLanguage !== language) {
    console.info(
      `Unknown locale ${language}, falling back to ${lowercaseLanguage}`,
    );
    return resolveLanguage(lowercaseLanguage);
  }

  if (language.includes('-')) {
    const fallback = language.split('-')[0];
    console.info(`Unknown locale ${language}, falling back to ${fallback}`);
    return resolveLanguage(fallback);
  }

  return undefined;
};

export const setI18NextLanguage = (language: string | null) => {
  const defaultLanguages = Array.isArray(navigator.languages)
    ? navigator.languages
    : [navigator.language || 'en'];
  const languagesToTry = language ? [language] : defaultLanguages;

  let resolved: string | undefined;

  for (const lang of languagesToTry) {
    resolved = resolveLanguage(lang);
    if (resolved) break;
  }

  if (!resolved) {
    // Fall back to English
    console.info(
      language
        ? `Unknown locale ${language}, falling back to en`
        : `Unknown locales [${languagesToTry.join(', ')}] falling back to en`,
    );
    resolved = 'en';
  }

  if (resolved === i18n.language) {
    return; // language is already set
  }

  void i18n.changeLanguage(resolved);
};
