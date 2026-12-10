import { cloneElement, useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactElement, type ReactNode } from 'react';
import { CircleAlert, LoaderCircle, X } from 'lucide-react';
import { useWorkspace } from '../app/workspace';

export function Button({ variant = 'secondary', className = '', type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  return <button type={type} className={'btn btn-' + variant + ' ' + className} {...props} />;
}
export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{actions && <div className="page-actions">{actions}</div>}</header>;
}
export function Panel({ title, description, actions, children, className = '' }: { title?: string; description?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={'panel ' + className}>
    {(title || actions) && <div className="panel-heading"><div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>{actions}</div>}
    {children}
  </section>;
}

const green = new Set(['On Track', 'Pass', 'Approved', 'Resolved', 'Verified', 'Complete', 'Completed', 'Active']);
const amber = new Set(['Margin Bleed Risk', 'In Progress', 'Under Review', 'Pending Approval', 'High', 'On hold', 'To Receive and Bill']);
const red = new Set(['Schedule Delay', 'Margin Bleed', 'Fail', 'Critical', 'Rejected', 'Cancelled', 'Open']);
export function Badge({ value, tone }: { value: string; tone?: 'green' | 'amber' | 'red' | 'blue' | 'muted' }) {
  const color = tone ?? (green.has(value) ? 'green' : amber.has(value) ? 'amber' : red.has(value) ? 'red' : 'muted');
  return <span className={'badge badge-' + color}><i />{value}</span>;
}
export function Field({ label, children, wide }: { label: string; children: ReactElement<{ id?: string }>; wide?: boolean }) {
  const fallbackId = useId();
  const id = children.props.id ?? fallbackId;
  return <div className={'field' + (wide ? ' field-wide' : '')}><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Loading({ children = 'Loading…' }: { children?: ReactNode }) {
  return <div className="empty" role="status"><LoaderCircle className="animate-spin" size={17} />{children}</div>;
}
export function ErrorNote({ message }: { message?: string }) {
  return message ? <div className="error-note" role="alert"><CircleAlert size={16} />{message}</div> : null;
}
export function Progress({ value, label }: { value: number; label?: string }) {
  const percent = Math.max(0, Math.min(100, value));
  return <div className="progress-line"><div className="progress-track" role="progressbar" aria-label={label ?? 'Progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: percent + '%' }} /></div><span>{Math.round(percent)}%</span></div>;
}

export function Modal({ title, children, close, wide = false, drawer = false }: { title: string; children: ReactNode; close: () => void; wide?: boolean; drawer?: boolean }) {
  const { toast } = useWorkspace();
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} aria-labelledby={heading} className={'modal ' + (drawer ? 'drawer' : wide ? 'modal-wide' : '')}
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className="modal-content">
      <div className="modal-heading"><h2 id={heading}>{title}</h2><Button variant="ghost" aria-label="Close" onClick={close}><X size={20} /></Button></div>
      <div className="modal-body">{toast?.error && <div className="mb-3"><ErrorNote message={toast.message} /></div>}{children}</div>
    </div>
  </dialog>;
}
