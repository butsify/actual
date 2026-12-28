import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@actual-app/components/button';
import { SvgDelete } from '@actual-app/components/icons/v0';

import { useInputRefValue } from '#hooks/useInputRefValue';

type NoteClearButtonProps = {
  inputRef: RefObject<HTMLInputElement | null>;
  disabled?: boolean;
  onClear?: () => void;
};

export function NoteClearButton({
  inputRef,
  disabled,
  onClear,
}: NoteClearButtonProps) {
  const { t } = useTranslation();
  const [inputValue, setInputValue] = useInputRefValue(inputRef);

  if (!inputValue || disabled) {
    return null;
  }

  return (
    <Button
      variant="bare"
      aria-label={t('Clear note')}
      style={{ color: 'inherit', padding: 1 }}
      onPointerDown={e => e.preventDefault()}
      onClick={() => {
        setInputValue('');
        onClear?.();
      }}
    >
      <SvgDelete width={15} height={15} />
    </Button>
  );
}
