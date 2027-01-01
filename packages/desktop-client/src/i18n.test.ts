import i18n from 'i18next';

import { availableLanguages, loadLanguage, setI18NextLanguage } from './i18n';

vi.mock('i18next', () => {
  const i18nMock = {
    use: vi.fn().mockReturnThis(),
    init: vi.fn().mockResolvedValue(undefined),
    changeLanguage: vi.fn(),
  };
  return {
    default: i18nMock,
  };
});

vi.mock('./languages', () => ({
  languages: {
    '/locale/en.json': vi.fn(),
    '/locale/uk.json': vi.fn(),
    '/locale/pt-BR.json': vi.fn(),
    '/locale/de.json': vi.fn().mockResolvedValue({
      Balance: 'Saldo',
      Current: 'Upstream translation',
    }),
  },
}));

vi.hoisted(vi.resetModules);

describe('setI18NextLanguage', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
  });

  it('adds fork translations while preserving upstream translations', async () => {
    const translations = await loadLanguage('de');

    expect(translations['Current account balance']).toBe(
      'Aktueller Kontostand',
    );
    expect(translations['Roll over overspending to next month']).toBe(
      'Überziehung ins nächste Monat übertragen',
    );
    expect(translations['Accept overspending']).toBe('Überziehung akzeptieren');
    expect(translations['Enable permanent rollover']).toBe(
      'Dauerhaftes Rollover aktivieren',
    );
    expect(translations['Sync all accounts']).toBe(
      'Alle Konten synchronisieren',
    );
    expect(translations['Push notifications']).toBe('Push-Benachrichtigungen');
    expect(translations['Transfer to another category']).toBe(
      'In andere Kategorie umschichten',
    );
    expect(translations['→ +{{amount}} carried over from last month']).toBe(
      '→ +{{amount}} aus dem Vormonat übertragen',
    );
    expect(translations['→| −{{cover}} overspending from last month']).toBe(
      '→| −{{cover}} Überziehung aus dem Vormonat',
    );
    expect(translations['Actual (adjusted):']).toBe('Ist (bereinigt):');
    expect(translations['Clear note']).toBe('Notiz löschen');
    expect(translations.Balance).toBe('Saldo');
    expect(translations.Current).toBe('Upstream translation');
  });

  afterEach(vi.unstubAllGlobals);

  test('should set system default language when no language is provided', () => {
    vi.stubGlobal('navigator', { language: 'uk' });

    setI18NextLanguage('');

    expect(vi.mocked(i18n).changeLanguage).toHaveBeenCalledWith('uk');
  });

  test('should set the provided language if it is available', () => {
    const language = availableLanguages[0];

    setI18NextLanguage(language);

    expect(vi.mocked(i18n).changeLanguage).toHaveBeenCalledWith(language);
  });

  test('should fallback to English if the provided language is unavailable', () => {
    vi.spyOn(console, 'info');

    setI18NextLanguage('unknown');

    expect(console.info).toHaveBeenCalledWith(
      'Unknown locale unknown, falling back to en',
    );
    expect(vi.mocked(i18n).changeLanguage).toHaveBeenCalledWith('en');
  });

  test('should successfully use a language with a region code if it is known', () => {
    const language = 'pt-BR';

    setI18NextLanguage(language);

    expect(vi.mocked(i18n).changeLanguage).toHaveBeenCalledWith(language);
  });

  test('should fallback to base language if the provided language has an unknown region code', () => {
    vi.spyOn(console, 'info');

    setI18NextLanguage('uk-ZZ');

    expect(console.info).toHaveBeenCalledWith(
      'Unknown locale uk-ZZ, falling back to uk-zz',
    );
    expect(vi.mocked(i18n).changeLanguage).toHaveBeenCalledWith('uk');
  });

  test('should fallback to lowercase language if the provided language has uppercase letters', () => {
    vi.spyOn(console, 'info');

    setI18NextLanguage('EN');

    expect(console.info).toHaveBeenCalledWith(
      'Unknown locale EN, falling back to en',
    );
    expect(vi.mocked(i18n).changeLanguage).toHaveBeenCalledWith('en');
  });
});
