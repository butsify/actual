import { setNumberFormat } from '@actual-app/core/shared/util';
import { render, screen } from '@testing-library/react';

import {
  configureTestAppStore,
  createTestQueryClient,
  TestProviders,
} from '#mocks';

import { Saved } from './Saved';

let sheetValues: Record<string, number> = {};

vi.mock('#components/budget/tracking/TrackingBudgetComponents', () => ({
  useTrackingSheetValue: (binding: string | { name: string }) => {
    const name = typeof binding === 'string' ? binding : binding.name;
    return sheetValues[name] ?? 0;
  },
}));

function renderSaved(props: { projected: boolean; isCurrentMonth?: boolean }) {
  const queryClient = createTestQueryClient();
  const store = configureTestAppStore({ queryClient });
  return render(
    <TestProviders store={store} queryClient={queryClient}>
      <Saved {...props} />
    </TestProviders>,
  );
}

describe('tracking budget Saved summary (Variante A)', () => {
  beforeEach(() => {
    setNumberFormat({ format: 'comma-dot', hideFraction: false });
    sheetValues = {
      'total-saved': 7144,
      'real-saved': -123585,
      'total-rollover-in': 200000,
      'total-rollover-out': -50488,
      'adjusted-saved': 126903,
    };
  });

  it('shows rollover-adjusted savings as headline value for past months', () => {
    renderSaved({ projected: false, isCurrentMonth: false });

    expect(screen.getByText('Saved:')).toBeInTheDocument();
    expect(screen.getByText('1,269.03')).toBeInTheDocument();
    expect(screen.queryByText('Overspent:')).not.toBeInTheDocument();
    expect(screen.queryByText('Current:')).not.toBeInTheDocument();
  });

  it('shows projected savings headline and live adjusted Current sub-line in current month', () => {
    renderSaved({ projected: true, isCurrentMonth: true });

    expect(screen.getByText('Projected savings:')).toBeInTheDocument();
    expect(screen.getByText('71.44')).toBeInTheDocument();
    expect(screen.getByText('Current:')).toBeInTheDocument();
    expect(screen.getByText('+1,269.03')).toBeInTheDocument();
  });

  it('hides Current sub-line on future months', () => {
    renderSaved({ projected: true, isCurrentMonth: false });

    expect(screen.getByText('Projected savings:')).toBeInTheDocument();
    expect(screen.getByText('71.44')).toBeInTheDocument();
    expect(screen.queryByText('Current:')).not.toBeInTheDocument();
  });
});
