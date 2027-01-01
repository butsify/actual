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
    // Budget cell breakdown, carryover-in & transfers
    'Base: {{amount}}': 'Basis: {{amount}}',
    '+ {{cover}} overspending rollover': '+ {{cover}} Überziehungs-Rollover',
    '→| +{{cover}} overspending rollover':
      '→| +{{cover}} Überziehungs-Rollover',
    '→| −{{cover}} overspending from last month':
      '→| −{{cover}} Überziehung aus dem Vormonat',
    '→ +{{amount}} carried over from last month':
      '→ +{{amount}} aus dem Vormonat übertragen',
    '→ −{{amount}} carried over from last month':
      '→ −{{amount}} aus dem Vormonat übertragen',
    '⇄ +{{amount}} from {{name}}': '⇄ +{{amount}} von {{name}}',
    '⇄ −{{amount}} to {{name}}': '⇄ −{{amount}} an {{name}}',
    transfers: 'Umschichtungen',
    'Transfer to another category': 'In andere Kategorie umschichten',
    'Cover from another category': 'Aus anderer Kategorie decken',
    'Budget transfers ({{count}})': 'Budget-Umschichtungen ({{count}})',
    'Budget transfers': 'Budget-Umschichtungen',
    'Transfer budget': 'Budget umschichten',
    'Transfer from {{name}}': 'Von {{name}} umschichten',
    'Cover {{name}}': '{{name}} decken',
    'Cover overspending': 'Überziehung decken',
    'Transfers: {{name}}': 'Umschichtungen: {{name}}',
    'Transferred {{amount}} from {{from}} to {{to}}.':
      '{{amount}} von {{from}} nach {{to}} umgeschichtet.',
    'Budget transfer removed.': 'Budget-Umschichtung entfernt.',
    'Amount to transfer': 'Umzuschichtender Betrag',
    'Amount to cover': 'Zu deckender Betrag',
    'Max: {{amount}}': 'Max.: {{amount}}',
    'Cannot transfer more than the available balance ({{amount}}).':
      'Es kann nicht mehr als der verfügbare Rest ({{amount}}) umgeschichtet werden.',
    'To:': 'Nach:',
    'From:': 'Von:',
    'Filter categories...': 'Kategorien filtern…',
    'No categories with available balance left in this month.':
      'In diesem Monat gibt es keine Kategorien mit verfügbarem Guthaben.',
    'No matching categories found.': 'Keine passenden Kategorien gefunden.',
    Preview: 'Vorschau',
    Transfer: 'Umschichten',
    'Existing transfers ({{count}})': 'Bestehende Umschichtungen ({{count}})',
    'No budget transfers in this month.':
      'In diesem Monat gibt es keine Budget-Umschichtungen.',
    'Remove transfer of {{amount}} from {{from}} to {{to}}':
      'Umschichtung von {{amount}} von {{from}} nach {{to}} entfernen',
    // Rollover-adjusted tracking savings
    'Current:': 'Aktuell:',
    'Actual: {{amount}}': 'Aktuell: {{amount}}',
    'Actual (adjusted):': 'Ist (bereinigt):',
    'Bank cashflow:': 'Konto-Cashflow:',
    'From previous month:': 'Aus Vormonat:',
    'To next month:': 'In Folgemonat:',
    'Difference:': 'Differenz:',
    'Projected savings:': 'Geplante Ersparnis:',
    'Projected savings': 'Geplante Ersparnis',
    'Saved:': 'Gespart:',
    'Overspent:': 'Überzogen:',
    // Bank sync & server sync status card
    'Bank sync': 'Banksynchronisierung',
    'Scheduled server sync runs daily at {{times}} ({{timeZone}}). Pull-to-refresh only syncs your budget data to save bank requests.':
      'Der geplante Server-Sync läuft täglich um {{times}} ({{timeZone}}). Runterziehen synchronisiert nur noch deine Budgetdaten, um Bankabrufe zu sparen.',
    'Pull-to-refresh only syncs your budget data to save bank requests. Use the button below to fetch new bank transactions.':
      'Runterziehen synchronisiert nur noch deine Budgetdaten, um Bankabrufe zu sparen. Nutze den Button rechts, um neue Bankbuchungen abzurufen.',
    'Sync all accounts': 'Alle Konten synchronisieren',
    'Syncing…': 'Synchronisiere…',
    'Last server sync ({{time}}): {{error}}':
      'Letzter Server-Sync ({{time}}): {{error}}',
    'Last server sync ({{time}}): {{count}} new transactions ({{expenses}} expenses)':
      'Letzter Server-Sync ({{time}}): {{count}} neue Buchungen ({{expenses}} Ausgaben)',
    Failed: 'Fehlgeschlagen',
    'Push notification settings →': 'Push-Benachrichtigungen →',
    "Download new transactions from your linked accounts in the background while Actual is open. A sync runs when any account hasn't synced within the chosen interval, including syncs from other devices.":
      'Lädt neue Buchungen von deinen verknüpften Konten im Hintergrund, während Actual geöffnet ist. Ein Sync läuft, sobald ein Konto länger als das gewählte Intervall nicht synchronisiert wurde (inkl. Syncs anderer Geräte).',
    'Every 12 hours': 'Alle 12 Stunden',
    'Every day': 'Täglich',
    'Every week': 'Wöchentlich',
    'Custom interval': 'Benutzerdefiniert',
    // Push notifications
    'Push notifications': 'Push-Benachrichtigungen',
    'Receive browser push alerts when scheduled server bank sync imports new expenses or encounters an error.':
      'Erhalte Browser-Push-Nachrichten, wenn der geplante Server-Banksync neue Ausgaben importiert oder auf einen Fehler stößt.',
    Enable: 'Aktivieren',
    Disable: 'Deaktivieren',
    'Test push': 'Test-Push senden',
    'This browser does not support Web Push notifications. On iOS/Android install Actual as a PWA first.':
      'Dieser Browser unterstützt keine Web-Push-Benachrichtigungen. Installiere Actual auf iOS/Android zuerst als App (PWA).',
    'Failed to load push notification settings from the server.':
      'Push-Einstellungen konnten nicht vom Server geladen werden.',
    'Notification permission was denied by the browser.':
      'Die Berechtigung für Benachrichtigungen wurde vom Browser verweigert.',
    'Browser returned an incomplete push subscription.':
      'Der Browser hat ein unvollständiges Push-Abo zurückgegeben.',
    'Failed to subscribe.':
      'Anmeldung für Push-Benachrichtigungen fehlgeschlagen.',
    'Push notifications are now enabled for this device.':
      'Push-Benachrichtigungen sind für dieses Gerät jetzt aktiviert.',
    'Could not enable push notifications.':
      'Push-Benachrichtigungen konnten nicht aktiviert werden.',
    'Push notifications disabled for this device.':
      'Push-Benachrichtigungen wurden für dieses Gerät deaktiviert.',
    'Could not disable push notifications.':
      'Push-Benachrichtigungen konnten nicht deaktiviert werden.',
    'Failed to send test notification.':
      'Test-Benachrichtigung konnte nicht gesendet werden.',
    'Test notification sent ({{sent}} delivered, {{failed}} failed).':
      'Test-Benachrichtigung gesendet ({{sent}} zugestellt, {{failed}} fehlgeschlagen).',
    // Mobile note clear
    'Clear note': 'Notiz löschen',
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
