import Icon from './Icon.jsx';

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="loading-screen">
      <span className="spinner" />
      <span className="muted">{label}</span>
    </div>
  );
}

export function Card({ title, subtitle, actions, children, className = '', bodyClassName = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <div className="muted small">{subtitle}</div>}
          </div>
          {actions && <div className="row wrap">{actions}</div>}
        </div>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function StatCard({ label, value, foot, icon = 'chart', tone = 'primary' }) {
  return (
    <div className="stat-card">
      <div className="row between">
        <div className="stat-label">{label}</div>
        <div className={`stat-icon ${tone}`}>
          <Icon name={icon} size={17} />
        </div>
      </div>
      <div className="stat-value">{value}</div>
      {foot && <div className="stat-foot">{foot}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'muted' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Empty({ text = 'Nothing here yet' }) {
  return <div className="empty-state">{text}</div>;
}

export function Modal({ open, title, onClose, children, footer, wide = false }) {
  if (!open) return null;
  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
      role="presentation"
    >
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Bars({ items = [], format = (value) => value, height = 120 }) {
  const max = Math.max(1, ...items.map((item) => Number(item.value) || 0));
  if (!items.length) return <Empty text="No data for this period" />;
  return (
    <div className="bars" style={{ height }}>
      {items.map((item) => (
        <div className="bar-col" key={item.label}>
          <span className="bar-label">{format(item.value)}</span>
          <div
            className="bar"
            style={{ height: `${Math.max(4, ((Number(item.value) || 0) / max) * 100)}%` }}
            title={`${item.label}: ${format(item.value)}`}
          />
          <span className="bar-label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Progress({ value = 0, tone = 'primary' }) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="progress" aria-hidden="true">
      <span className={tone} style={{ width: `${width}%` }} />
    </div>
  );
}

export function Alert({ children, tone = 'error' }) {
  if (!children) return null;
  return <div className={`alert ${tone}`}>{children}</div>;
}
