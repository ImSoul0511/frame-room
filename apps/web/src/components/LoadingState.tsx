import { Spinner } from '@astryxdesign/core/Spinner';
import { useStrings } from '../lib/i18n';
import './loading-state.css';

export function LoadingState({
  label,
  size = 'section',
}: {
  label?: string;
  size?: 'compact' | 'section' | 'page';
}) {
  const t = useStrings();
  return (
    <div className={`loading-state loading-state-${size}`} role="status">
      <span aria-hidden="true" className="loading-state-icon">
        <Spinner size={size === 'compact' ? 'sm' : 'md'} shade="inherit" />
      </span>
      <span>{label ?? t.pending}</span>
    </div>
  );
}
