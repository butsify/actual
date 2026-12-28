import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { BalanceMenu } from './BalanceMenu';

let sheetValues: Record<string, number | boolean | null> = {};

vi.mock('./TrackingBudgetComponents', () => ({
  useTrackingSheetValue: (binding: string | { name: string }) => {
    const name = typeof binding === 'string' ? binding : binding.name;
    return sheetValues[name] ?? null;
  },
}));

describe('tracking BalanceMenu', () => {
  beforeEach(() => {
    sheetValues = {};
  });

  it('shows rollover, accept, and permanent rollover when overspent', async () => {
    sheetValues = { 'leftover-food': -42143 };
    const onCarryover = vi.fn();
    const onOverspendRollover = vi.fn();
    const onAcceptOverspending = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={onCarryover}
        onOverspendRollover={onOverspendRollover}
        onAcceptOverspending={onAcceptOverspending}
      />,
    );

    await userEvent.click(
      screen.getByText('Roll over overspending to next month'),
    );
    expect(onOverspendRollover).toHaveBeenCalledWith(true);

    await userEvent.click(screen.getByText('Accept overspending'));
    expect(onAcceptOverspending).toHaveBeenCalledWith(-42143);

    await userEvent.click(screen.getByText('Enable permanent rollover'));
    expect(onCarryover).toHaveBeenCalledWith(true);
  });

  it('offers to undo accepted overspending when balance is within threshold', async () => {
    sheetValues = {
      'leftover-food': -40000,
      'overspend-accepted-food': -42143,
    };
    const onAcceptOverspending = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={vi.fn()}
        onOverspendRollover={vi.fn()}
        onAcceptOverspending={onAcceptOverspending}
      />,
    );

    await userEvent.click(screen.getByText('Undo accepted overspending'));
    expect(onAcceptOverspending).toHaveBeenCalledWith(null);
  });

  it('offers to accept again when spending drops below accepted threshold', async () => {
    sheetValues = {
      'leftover-food': -50000,
      'overspend-accepted-food': -42143,
    };
    const onAcceptOverspending = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={vi.fn()}
        onOverspendRollover={vi.fn()}
        onAcceptOverspending={onAcceptOverspending}
      />,
    );

    await userEvent.click(screen.getByText('Accept overspending'));
    expect(onAcceptOverspending).toHaveBeenCalledWith(-50000);
  });

  it('shows only remove option when one-month overspending rollover is active', async () => {
    sheetValues = {
      'leftover-food': -42143,
      'overspend-rollover-food': true,
    };
    const onOverspendRollover = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={vi.fn()}
        onOverspendRollover={onOverspendRollover}
        onAcceptOverspending={vi.fn()}
      />,
    );

    expect(screen.queryByText('Accept overspending')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Enable permanent rollover'),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Remove overspending rollover'));
    expect(onOverspendRollover).toHaveBeenCalledWith(false);
  });

  it('shows only remove permanent rollover when carryover is active', async () => {
    sheetValues = {
      'leftover-food': -42143,
      'carryover-food': true,
    };
    const onCarryover = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={onCarryover}
        onOverspendRollover={vi.fn()}
        onAcceptOverspending={vi.fn()}
      />,
    );

    expect(
      screen.queryByText('Roll over overspending to next month'),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Remove permanent rollover'));
    expect(onCarryover).toHaveBeenCalledWith(false);
  });

  it('shows only permanent rollover when balance is not negative', () => {
    sheetValues = { 'leftover-food': 0 };

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={vi.fn()}
        onOverspendRollover={vi.fn()}
        onAcceptOverspending={vi.fn()}
      />,
    );

    expect(
      screen.queryByText('Roll over overspending to next month'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Accept overspending')).not.toBeInTheDocument();
    expect(screen.getByText('Enable permanent rollover')).toBeInTheDocument();
  });

  it('offers transfer action when balance is positive and onTransfer is provided', async () => {
    sheetValues = { 'leftover-food': 12500 };
    const onTransfer = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={vi.fn()}
        onTransfer={onTransfer}
      />,
    );

    await userEvent.click(screen.getByText('Transfer to another category'));
    expect(onTransfer).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByText('Cover from another category'),
    ).not.toBeInTheDocument();
  });

  it('offers cover action when overspent and onCover is provided', async () => {
    sheetValues = { 'leftover-food': -5000 };
    const onCover = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={vi.fn()}
        onOverspendRollover={vi.fn()}
        onAcceptOverspending={vi.fn()}
        onCover={onCover}
      />,
    );

    await userEvent.click(screen.getByText('Cover from another category'));
    expect(onCover).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByText('Transfer to another category'),
    ).not.toBeInTheDocument();
  });

  it('offers manage transfers option when transferCount > 0', async () => {
    sheetValues = { 'leftover-food': 0 };
    const onManageTransfers = vi.fn();

    render(
      <BalanceMenu
        categoryId="food"
        onCarryover={vi.fn()}
        onManageTransfers={onManageTransfers}
        transferCount={2}
      />,
    );

    await userEvent.click(screen.getByText('Budget transfers (2)'));
    expect(onManageTransfers).toHaveBeenCalledTimes(1);
  });
});
