import React, { useRef } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TestProviders } from '#mocks';

import { NoteClearButton } from './NoteClearButton';

function Harness({
  defaultValue = '',
  disabled = false,
  onClear,
}: {
  defaultValue?: string;
  disabled?: boolean;
  onClear?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div>
      <input ref={inputRef} defaultValue={defaultValue} aria-label="Notes" />
      <NoteClearButton
        inputRef={inputRef}
        disabled={disabled}
        onClear={onClear}
      />
    </div>
  );
}

describe('NoteClearButton', () => {
  it('stays hidden when the input is empty or disabled', () => {
    const { rerender } = render(
      <TestProviders>
        <Harness defaultValue="" />
      </TestProviders>,
    );
    expect(screen.queryByRole('button', { name: 'Clear note' })).toBeNull();

    rerender(
      <TestProviders>
        <Harness defaultValue="Some note" disabled />
      </TestProviders>,
    );
    expect(screen.queryByRole('button', { name: 'Clear note' })).toBeNull();
  });

  it('clears the note in one click and invokes onClear', () => {
    const onClear = vi.fn();
    render(
      <TestProviders>
        <Harness defaultValue="Supermarkt #einkauf" onClear={onClear} />
      </TestProviders>,
    );

    const button = screen.getByRole('button', { name: 'Clear note' });
    fireEvent.click(button);

    expect((screen.getByLabelText('Notes') as HTMLInputElement).value).toBe('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Clear note' })).toBeNull();
  });
});
