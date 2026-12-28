export function LoadingState({ label = "Loading your learning space…" }: { label?: string }) {
  return <div className="state-card" role="status"><span className="spinner" />{label}</div>;
}

export function ErrorState({ message = "Something went wrong. Please try again." }: { message?: string }) {
  return <div className="state-card error-state" role="alert"><span className="state-symbol">!</span><div><strong>We couldn’t load this</strong><p>{message}</p></div></div>;
}

export function EmptyState({ title, message }: { title: string; message: string }) {
  return <div className="state-card empty-state"><span className="empty-icon" aria-hidden="true">✦</span><div><strong>{title}</strong><p>{message}</p></div></div>;
}
