import { Link, type To } from 'react-router-dom';
import { useStrings } from '../lib/i18n';

type BackControlProps = {
  label?: string;
  className?: string;
  iconOnly?: boolean;
} & ({ to: To } | { onClick: () => void; disabled?: boolean });

export function BackControl(props: BackControlProps) {
  const t = useStrings();
  const { label = t.back, className, iconOnly = false } = props;
  const classes = ['button-link', 'back-control', iconOnly && 'back-control-icon', className]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 12H5m0 0 7-7m-7 7 7 7" />
      </svg>
      {!iconOnly && label}
    </>
  );
  return 'to' in props ? (
    <Link to={props.to} className={classes} aria-label={iconOnly ? label : undefined}>
      {content}
    </Link>
  ) : (
    <button
      type="button"
      className={classes}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
    >
      {content}
    </button>
  );
}
