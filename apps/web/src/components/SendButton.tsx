export function SendButton({
  label,
  disabled,
  pending,
}: {
  label: string;
  disabled: boolean;
  pending: boolean;
}) {
  return (
    <button
      className="message-send-button"
      type="submit"
      aria-label={label}
      title={label}
      aria-busy={pending}
      disabled={disabled || pending}
    >
      <svg
        aria-hidden="true"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3" />
      </svg>
    </button>
  );
}
