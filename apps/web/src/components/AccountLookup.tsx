import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { TextInput } from '@astryxdesign/core/TextInput';
import { lookupEmailSchema, maxEmailLength } from '@frameroom/shared';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import { useStrings } from '../lib/i18n';
import { isTextComposition } from '../lib/text-composition';
import { UserAvatar } from './UserAvatar';
import './account-lookup.css';

type AccountSuggestion = {
  id: string;
  displayName: string;
  userName?: string | null;
  avatarPath?: string | null;
  subtitle?: string;
};

type LookupInput = {
  value: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  maxLength: number;
  autoComplete: 'off';
  role?: 'combobox';
  'aria-autocomplete'?: 'list';
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
  'aria-activedescendant'?: string;
};

export function AccountLookup<T extends AccountSuggestion>({
  label,
  value,
  onChange,
  onSelect,
  search,
  scope,
  className,
  emptyMessage,
  selected = false,
  required = false,
  disabled = false,
  enabled = true,
  maxLength = maxEmailLength,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (account: T) => void;
  search: (term: string, signal: AbortSignal) => Promise<T[]>;
  scope: string;
  className?: string;
  emptyMessage?: string;
  selected?: boolean;
  required?: boolean;
  disabled?: boolean;
  enabled?: boolean;
  maxLength?: number;
  children?: (input: LookupInput) => ReactNode;
}) {
  const t = useStrings();
  const { session } = useAuth();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string>();
  const [debouncedTerm, setDebouncedTerm] = useState('');
  const term = value.trim().replace(/^@/, '');
  const showLookup = enabled && !selected && !disabled && open && term.length >= 2;
  const incompleteEmail = term.includes('@') && !lookupEmailSchema.safeParse(term).success;
  const canSearch = showLookup && !incompleteEmail;
  useEffect(() => {
    if (!canSearch) return;
    const timer = setTimeout(() => setDebouncedTerm(term), 200);
    return () => clearTimeout(timer);
  }, [canSearch, term]);
  const ready = canSearch && term === debouncedTerm;
  const query = useQuery({
    queryKey: ['account-suggestions', session?.user.id, scope, debouncedTerm],
    enabled: ready,
    queryFn: ({ signal }) => search(debouncedTerm, signal),
  });
  const results = ready && !query.isFetching && !query.error ? (query.data ?? []) : [];
  const active = results.findIndex((account) => account.id === activeId);
  const optionId = (index: number) => `${listId}-${index}`;
  const close = () => {
    setOpen(false);
    setActiveId(undefined);
  };
  const select = (account: T) => {
    close();
    onSelect(account);
  };
  const input: LookupInput = {
    value,
    onChange: (value) => {
      setOpen(true);
      setActiveId(undefined);
      onChange(value);
    },
    onFocus: () => setOpen(true),
    onKeyDown: (event) => {
      if (!enabled || isTextComposition(event.nativeEvent)) return;
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        close();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (!open) setOpen(true);
        if (!results.length) return;
        event.preventDefault();
        const next =
          event.key === 'ArrowDown'
            ? (active + 1) % results.length
            : active > 0
              ? active - 1
              : results.length - 1;
        setActiveId(results[next].id);
        document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Enter' && results[active]) {
        event.preventDefault();
        select(results[active]);
      }
    },
    maxLength,
    autoComplete: 'off',
    role: enabled ? 'combobox' : undefined,
    'aria-autocomplete': enabled ? 'list' : undefined,
    'aria-expanded': enabled ? results.length > 0 : undefined,
    'aria-controls': results.length ? listId : undefined,
    'aria-activedescendant': results[active] ? optionId(active) : undefined,
  };
  const status =
    showLookup && incompleteEmail
      ? t.discovery.fullEmailHint
      : canSearch && (!ready || query.isFetching)
        ? t.pending
        : ready && query.error
          ? query.error.message
          : ready && query.isSuccess && !results.length
            ? emptyMessage
            : undefined;
  return (
    <div
      className={className ? `account-lookup ${className}` : 'account-lookup'}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      {children ? (
        children(input)
      ) : (
        <TextInput
          {...input}
          label={label}
          isRequired={required}
          containerClassName={required ? 'fr-required-field' : undefined}
          isDisabled={disabled}
          width="100%"
        />
      )}
      {results.length ? (
        <div className="account-lookup-popup" id={listId} role="listbox" aria-label={label}>
          {results.map((account, index) => (
            <button
              type="button"
              role="option"
              id={optionId(index)}
              key={`${account.id}:${index}`}
              tabIndex={-1}
              aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(account)}
            >
              <UserAvatar name={account.displayName} avatarPath={account.avatarPath} />
              <span>
                <strong>{account.displayName}</strong>
                {account.userName ? (
                  <small>@{account.userName}</small>
                ) : account.subtitle ? (
                  <small>{account.subtitle}</small>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      ) : status ? (
        <div className="account-lookup-popup account-lookup-status" role="status">
          {status}
        </div>
      ) : null}
    </div>
  );
}
