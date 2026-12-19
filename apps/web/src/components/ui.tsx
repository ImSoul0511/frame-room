import {
  Children,
  isValidElement,
  useId,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { genres } from '@frameroom/shared';
import { useStrings } from '../lib/i18n';
import { isUnauthorized } from '../lib/api';
import { Botanical } from './Botanical';
import { SessionExpired } from './SessionExpired';
import { ModalSubmissionContext } from '../lib/modal-submission';

export function PageHeading({
  title,
  subtitle,
  action,
  artwork,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  artwork?: ReactNode;
}) {
  const t = useStrings();
  return (
    <header className="page-heading">
      {artwork ?? <Botanical className="page-heading-flower" />}
      <div>
        <p className="eyebrow">
          {t.eyebrow} / {t.personal}
        </p>
        <h1>{title}</h1>
        {subtitle ? <p className="muted">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  );
}
export function Action({
  children,
  onClick,
  pending = false,
  disabled = false,
  type = 'button',
  form,
  secondary = false,
}: {
  children: string;
  onClick?: () => void;
  pending?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  form?: string;
  secondary?: boolean;
}) {
  return (
    <Button
      label={children}
      onClick={onClick}
      type={type}
      form={form}
      isLoading={pending}
      isDisabled={disabled || pending}
      variant={secondary ? 'secondary' : 'primary'}
    />
  );
}
export function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  placeholder,
  autoComplete,
  description,
  error,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: 'text' | 'email' | 'password';
  required?: boolean;
  placeholder?: string;
  autoComplete?: string;
  description?: string;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <TextInput
      label={label}
      value={value}
      onChange={onChange}
      type={type}
      isRequired={required}
      containerClassName={required ? 'fr-required-field' : undefined}
      isDisabled={disabled}
      placeholder={placeholder}
      description={description}
      status={error ? { type: 'error', message: error } : undefined}
      autoComplete={
        autoComplete ??
        (type === 'email' ? 'email' : type === 'password' ? 'current-password' : undefined)
      }
      width="100%"
    />
  );
}
export function Area({
  label,
  value,
  onChange,
  placeholder,
  description,
  required = false,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  description?: string;
  required?: boolean;
  error?: string;
}) {
  return (
    <TextArea
      label={label}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      description={description}
      isRequired={required}
      containerClassName={required ? 'fr-required-field' : undefined}
      status={error ? { type: 'error', message: error } : undefined}
    />
  );
}
export function Select({
  label,
  searchPlaceholder,
  emptySearchText,
  hideLabel = false,
  disabled = false,
  value,
  onChange,
  children,
  required = false,
  error,
}: {
  label: string;
  searchPlaceholder?: string;
  emptySearchText?: string;
  hideLabel?: boolean;
  disabled?: boolean;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
  required?: boolean;
  error?: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const optionText = (node: ReactNode): string =>
    Children.toArray(node)
      .map((child) => {
        if (typeof child === 'string' || typeof child === 'number') return String(child);
        if (isValidElement<{ children?: ReactNode }>(child))
          return optionText(child.props.children);
        return '';
      })
      .join('');
  const options = Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>(
        child,
      ) ||
      child.type !== 'option'
    )
      return [];
    const text = optionText(child.props.children);
    return [
      { value: String(child.props.value ?? text), label: text, disabled: child.props.disabled },
    ];
  });
  return (
    <div className={`fr-selector-field${required ? ' fr-required-field' : ''}`}>
      <Selector
        ref={trigger}
        hasSearch={Boolean(searchPlaceholder)}
        searchPlaceholder={searchPlaceholder}
        emptySearchText={emptySearchText}
        label={label}
        isLabelHidden={hideLabel}
        isDisabled={disabled}
        placement="below"
        options={options}
        value={value}
        onChange={onChange}
        isRequired={required}
        status={error ? { type: 'error', message: error } : undefined}
        controlClassName="fr-selector-control"
      />
      {required ? (
        <select
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          onInvalid={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          {children}
        </select>
      ) : null}
    </div>
  );
}
export function NumberField({
  label,
  value,
  onChange,
  onClear,
  min = 0,
  max,
  required = false,
  error,
  unit,
}: {
  label: string;
  value: number | '';
  onChange: (v: number) => void;
  onClear?: () => void;
  min?: number;
  max?: number;
  required?: boolean;
  error?: string;
  unit?: string;
}) {
  const id = useId();
  return (
    <div className="native-field">
      <label htmlFor={id}>
        {label}
        {required ? (
          <span className="required-marker" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>
      <input
        id={id}
        type="number"
        aria-label={label}
        min={min}
        max={max}
        required={required}
        value={value}
        onChange={(e) => {
          if (e.target.value === '' && onClear) onClear();
          else onChange(e.target.valueAsNumber || 0);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [unit && `${id}-unit`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
        }
      />
      {unit && (
        <span id={`${id}-unit`} className="number-field-unit">
          {unit}
        </span>
      )}
      {error ? (
        <small id={`${id}-error`} role="alert">
          {error}
        </small>
      ) : null}
    </div>
  );
}
export { DateField } from './DateField';
export function GenreSelect({
  value,
  onChange,
  allowAll = false,
}: {
  value: string;
  onChange: (v: string) => void;
  allowAll?: boolean;
}) {
  const t = useStrings();
  return (
    <Select label={t.portfolio.genre} value={value} onChange={onChange} required={!allowAll}>
      {allowAll ? <option value="">{t.all}</option> : null}
      {genres.map((g) => (
        <option key={g} value={g}>
          {t.genreLabels[g]}
        </option>
      ))}
    </Select>
  );
}
export function Feedback({ error, success }: { error?: Error | null; success?: string | null }) {
  const t = useStrings();
  if (isUnauthorized(error)) return <SessionExpired />;
  if (error)
    return (
      <div role="alert" className="notice error">
        {error.name === 'ZodError' ? t.errors.invalid_input : error.message}
      </div>
    );
  if (success)
    return (
      <div role="status" className="notice success">
        {success}
      </div>
    );
  return null;
}
export function LoadingState({ label }: { label?: string }) {
  const t = useStrings();
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="loading-spinner" aria-hidden="true" />
      <span>{label ?? t.pending}</span>
    </div>
  );
}
export function PageLoading({ label }: { label?: string }) {
  const t = useStrings();
  return (
    <div className="app-layout">
      <div className="app-body workspace-loading" role="status" aria-live="polite" aria-busy="true">
        <div className="workspace-loading-bar" aria-hidden="true">
          <span className="skeleton-pill skeleton-brand" />
          <div className="workspace-loading-actions">
            <span className="skeleton-pill skeleton-circle" />
            <span className="skeleton-pill skeleton-sm" />
          </div>
        </div>
        <div className="workspace-loading-nav" aria-hidden="true">
          <span className="skeleton-pill skeleton-sm" />
          <span className="skeleton-pill skeleton-sm" />
          <span className="skeleton-pill skeleton-sm" />
          <span className="skeleton-pill skeleton-sm" />
        </div>
        <div className="workspace-loading-content">
          <span className="loading-spinner" aria-hidden="true" />
          <span className="muted">{label ?? t.pending}</span>
        </div>
      </div>
    </div>
  );
}
export function QueryState({
  query,
  empty = false,
  emptyMessage,
}: {
  query: { isPending: boolean; fetchStatus?: string; error: Error | null; refetch: () => unknown };
  empty?: boolean;
  emptyMessage?: string;
}) {
  const t = useStrings();
  if (isUnauthorized(query.error)) return <SessionExpired />;
  if (query.isPending && query.fetchStatus === 'idle') return null;
  if (query.isPending) return <LoadingState />;
  if (query.error)
    return (
      <div className="notice error" role="alert">
        {query.error.message}
        <Action secondary onClick={() => void query.refetch()}>
          {t.retry}
        </Action>
      </div>
    );
  if (empty)
    return (
      <p className="empty-state" role="status">
        {emptyMessage ?? t.empty}
      </p>
    );
  return null;
}
export function FilePicker({
  label,
  required = false,
  icon,
  onFile,
  onFiles,
  disabled = false,
  multiple = false,
  accept = 'image/jpeg,image/png,image/webp',
}: {
  label: string;
  required?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
  multiple?: boolean;
  accept?: string;
} & (
  | { onFile: (file: File) => void; onFiles?: never }
  | {
      onFiles: (files: File[]) => void;
      onFile?: never;
    }
)) {
  const id = useId();
  return (
    <div className="file-picker">
      <label htmlFor={id} title={icon ? label : undefined}>
        {icon}
        {icon ? <span className="sr-only">{label}</span> : label}
        {required && (
          <span className="required-marker" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      <input
        id={id}
        type="file"
        className="sr-only"
        accept={accept}
        disabled={disabled}
        multiple={multiple}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (onFiles && files.length) onFiles(files);
          else if (onFile) for (const file of files) onFile(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}
export function Form({
  children,
  onSubmit,
  noValidate = false,
  className,
  id,
}: {
  children: ReactNode;
  onSubmit: () => void;
  noValidate?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <form
      className={className ? `form-stack ${className}` : 'form-stack'}
      id={id}
      noValidate={noValidate}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}
export function Status({ status, label }: { status: string; label?: string }) {
  const t = useStrings();
  return (
    <span className={`status status-${status}`}>
      {label ??
        t.statuses[status as keyof typeof t.statuses] ??
        t.project[status as keyof typeof t.project] ??
        status}
    </span>
  );
}
export function Provenance({ value }: { value: string }) {
  const t = useStrings();
  return value === 'captured' ? null : (
    <span className="provenance">
      ✧ {value === 'ai_generated' ? t.project.aiGenerated : t.project.manipulated}
    </span>
  );
}
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Modal({
  title,
  onClose,
  children,
  pending = false,
  open = true,
  closeDisabled = false,
  className,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  pending?: boolean;
  open?: boolean;
  closeDisabled?: boolean;
  className?: string;
}) {
  const t = useStrings();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [submitted, setSubmitted] = useState(false);
  useEffect(() => {
    if (!open || pending || submitted) ref.current?.close();
    else ref.current?.showModal();
  }, [open, pending, submitted]);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.stopPropagation();
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      aria-labelledby={id}
      className={className ? `modal ${className}` : 'modal'}
    >
      <div className="row between modal-header">
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label={t.close}
          disabled={closeDisabled}
        />
      </div>
      <ModalSubmissionContext.Provider
        value={{ hide: () => setSubmitted(true), show: () => setSubmitted(false), close: onClose }}
      >
        {children}
      </ModalSubmissionContext.Provider>
    </dialog>
  );
}
