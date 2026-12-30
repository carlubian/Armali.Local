/* Nacre: React components integrated as ESM in @armali/ui. */
import React from 'react';
import ReactDOM from 'react-dom';
import { lexer } from 'marked'; // 15.0.12, MIT
import { ICONS } from './icons.js';
import * as MD from './md-text.js';
import * as CAL from './calendar.js';
const { useState, useRef, useEffect, useLayoutEffect, useId, Fragment } = React;
const cx = (...a) => a.filter(Boolean).join(' ');

/* ---------- foundations ---------- */
// strokes with no body: a duotone fill behind them reads as a stray box
const LINE_ONLY = new Set(['x', 'check', 'minus', 'plus', 'dots-three', 'corners-out', 'corners-in', 'caret-left', 'caret-right', 'caret-down', 'caret-up', 'text-align-left', 'arrows-left-right', 'sort-ascending', 'text-align-center', 'text-align-right', 'text-h', 'text-h-one', 'text-h-two', 'text-h-three', 'text-strikethrough', 'list-numbers']);
export function Icon({ name, size = 18, tone, label, className, style }) {
  const g = ICONS[name];
  if (!g) return null;
  const t = LINE_ONLY.has(name) ? 'line' : tone || (size >= 22 ? 'duotone' : 'line');
  return <svg className={cx('nc-icon', className)} width={size} height={size} viewBox="0 0 256 256" style={style}
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
    dangerouslySetInnerHTML={{ __html: t === 'duotone' ? g[1] : g[0] }} />;
}

export function IconTile({ name, hue, size = 48, halo = false, className }) {
  const r = size >= 60 ? 'var(--radius-xl)' : size >= 44 ? 'var(--radius-lg)' : size >= 32 ? 'var(--radius-md)' : 'var(--radius-sm)';
  return <span className={cx('nc-tile-icon', className)} data-hue={hue} data-halo={halo} style={{ width: size, height: size, '--r': r }}>
    <Icon name={name} tone="duotone" size={Math.round(size * (size < 32 ? 0.68 : 0.56))} /></span>;
}

/* Two curtains of light. Each is one wavy line drawn three times: a bright core, a glow above it and a tall haze, so
   the light has a crisp lower edge and fades upwards. Colours run along the line; the mask adds faint vertical rays. */
const CURTAINS = [
  { d: 'M-80 575 C 120 500 300 665 540 625 S 900 500 1120 560 S 1460 660 1700 540', stops: [1, 4, 1, 4, 2, 3, 2], seed: 7 },
  { d: 'M-80 250 C 200 130 420 280 700 215 S 1160 90 1360 185 S 1560 240 1700 150', stops: [4, 1, 4, 2, 3, 2], seed: 21 },
];
function Curtain({ d, stops, seed }) {
  const id = 'nc' + useId().replace(/[^\w]/g, '');
  const line = (dy, w, blur, o) => <path d={d} transform={`translate(0 ${dy})`} fill="none" stroke={`url(#${id}g)`} strokeWidth={w} opacity={o} filter={`url(#${id}b${blur})`} />;
  return <svg viewBox="0 0 1600 700" preserveAspectRatio="none">
    <defs><linearGradient id={`${id}g`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1600" y2="0">{stops.map((c, i) => <stop key={i} offset={i / (stops.length - 1)} style={{ stopColor: `var(--aurora-${c})` }} />)}</linearGradient>
      {[14, 38, 80].map(b => <filter key={b} id={`${id}b${b}`} filterUnits="userSpaceOnUse" x="-300" y="-400" width="2200" height="1500" colorInterpolationFilters="sRGB"><feGaussianBlur stdDeviation={b} /></filter>)}
      <filter id={`${id}r`} filterUnits="userSpaceOnUse" x="-100" y="-300" width="1800" height="1300" colorInterpolationFilters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="0.0075 0.0005" numOctaves="4" seed={seed} /><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.9 0 0 0 -0.35" /></filter>
      <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="-100" y="-300" width="1800" height="1300"><rect x="-100" y="-300" width="1800" height="1300" fill="#fff" opacity=".72" /><rect x="-100" y="-300" width="1800" height="1300" filter={`url(#${id}r)`} opacity=".8" /></mask></defs>
    <g mask={`url(#${id}m)`}>{line(-150, 320, 80, 0.62)}{line(-45, 120, 38, 0.6)}{line(-4, 30, 14, 0.6)}</g></svg>;
}

export function Backdrop({ children, drift = false, className, style }) {
  return <div className={cx('nc-root nc-backdrop', className)} style={style}>
    <div className="nc-aurora" data-drift={drift} aria-hidden="true">{CURTAINS.map(c => <Curtain key={c.seed} {...c} />)}</div>{children}</div>;
}

export function Glass({ as: As = 'div', level = 'panel', className, children, ...p }) {
  return <As className={cx(level === 'raised' ? 'nc-glass-raised' : level === 'bar' ? 'nc-glass-bar' : 'nc-glass', className)} {...p}>{children}</As>;
}

/* ---------- small marks ---------- */
export const Dot = ({ hue = 'mint', hollow, label }) =>
  <i className="nc-dot" data-hue={hue} data-hollow={hollow} role={label ? 'img' : undefined} aria-label={label} />;
export const Pill = ({ hue = 'neutral', icon, dot, solid, children }) =>
  <span className="nc-pill text-caption" data-hue={hue} data-solid={solid}>{icon && <Icon name={icon} size={15} />}{dot && <Dot hue={hue} />}{children}</span>;
export const Tag = ({ hue = 'neutral', children, onRemove }) =>
  <span className="nc-tag text-caption" data-hue={hue}>{children}{onRemove && <button type="button" aria-label={`Remove ${children}`} onClick={onRemove}><Icon name="x" size={12} /></button>}</span>;
export const Kbd = ({ children }) => <kbd className="nc-kbd" style={{ fontFamily: 'inherit' }}>{children}</kbd>;
export function Avatar({ name, hue = 'orchid', size = 30 }) {
  const i = name.split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return <span className="nc-avatar" data-hue={hue} role="img" aria-label={name} title={name} style={{ width: size, height: size }}>{i}</span>;
}

/* ---------- menus ---------- */
const Portal = ({ children }) => ReactDOM.createPortal(<div className="nc-portal">{children}</div>, document.body);
const usable = it => it && !['separator', 'heading', 'quick'].includes(it.type) && !it.disabled;

function MenuPanel({ items, at, level = 0, initialPath, onClose, onBack, onEnter, labelledBy, autoFocus }) {
  const ref = useRef(null), refs = useRef([]), timer = useRef(0), typed = useRef({ s: '', t: 0 });
  const flat = items.flatMap(it => it.type === 'quick' ? it.items.map(q => ({ ...q, quick: true })) : [it]);
  const [active, setActive] = useState(initialPath && initialPath.length ? initialPath[0] : -1);
  const [sub, setSub] = useState(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect(), w = ref.current.offsetWidth, h = ref.current.offsetHeight;
    const W = window.innerWidth, H = window.innerHeight, m = 8;
    let x, y;
    if (at.rect && at.side === 'right') {
      x = at.rect.right + 2; y = at.rect.top - 6;
      if (x + w > W - m) x = Math.max(m, at.rect.left - w - 2);
    } else if (at.rect) {
      x = at.rect.left; y = at.rect.bottom + 6;
      if (y + h > H - m && at.rect.top - h - 6 >= m) y = at.rect.top - h - 6;
    } else { x = at.x; y = at.y; if (x + w > W - m) x = Math.max(m, x - w); }
    setPos({ left: Math.max(m, Math.min(x, W - w - m)), top: Math.max(m, Math.min(y, H - h - m)) });
  }, [at]);
  const ready = !!pos;
  useEffect(() => {
    if (!ready) return;
    if (autoFocus) { const i = flat.findIndex(usable); setActive(i); (refs.current[i] || ref.current).focus({ preventScroll: true }); }
    if (initialPath && initialPath.length > 1) openSub(initialPath[0], false, initialPath.slice(1));
  }, [ready]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const openSub = (i, focus, path) => refs.current[i] &&
    setSub({ i, focus, path, at: { rect: refs.current[i].getBoundingClientRect(), side: 'right' } });
  const go = i => { setActive(i); refs.current[i] && refs.current[i].focus({ preventScroll: false }); };
  const step = d => { let i = active; for (let n = 0; n < flat.length; n++) { i = (i + d + flat.length) % flat.length; if (usable(flat[i])) return go(i); } };
  const pick = (it, i) => { if (it.items) return openSub(i, true); onClose(true); it.onSelect && it.onSelect(it); };
  const key = e => {
    e.stopPropagation();
    const it = flat[active], k = e.key;
    if (k === 'ArrowDown') step(1);
    else if (k === 'ArrowUp') step(-1);
    else if (k === 'Home') go(flat.findIndex(usable));
    else if (k === 'End') go(flat.length - 1 - [...flat].reverse().findIndex(usable));
    else if (k === 'ArrowRight') { if (it && it.quick) step(1); else if (it && it.items) openSub(active, true); }
    else if (k === 'ArrowLeft') { if (it && it.quick) step(-1); else if (level) onBack(); }
    else if (k === 'Escape') { level ? onBack() : onClose(true); }
    else if (k === 'Tab') onClose(true);
    else if (k.length === 1 && k !== ' ' && !e.ctrlKey && !e.metaKey) {
      const now = Date.now(); typed.current = { s: (now - typed.current.t > 600 ? '' : typed.current.s) + k.toLowerCase(), t: now };
      const i = flat.findIndex(x => usable(x) && x.label.toLowerCase().startsWith(typed.current.s)); if (i >= 0) go(i);
    } else return;
    e.preventDefault();
  };
  const hover = (it, i) => {
    setActive(i); clearTimeout(timer.current);
    timer.current = setTimeout(() => it.items && !it.disabled ? openSub(i, false) : setSub(null), 160);
  };
  const checks = flat.some(it => it.checked !== undefined);
  const Item = (it, i) => {
    const radio = it.checked !== undefined;
    return <button key={it.id || it.label} type="button" ref={el => refs.current[i] = el} tabIndex={-1} className="nc-mi text-label" data-hue={it.hue || 'neutral'}
      role={radio ? (it.radio ? 'menuitemradio' : 'menuitemcheckbox') : 'menuitem'} aria-checked={radio ? !!it.checked : undefined}
      aria-haspopup={it.items ? 'menu' : undefined} aria-expanded={it.items ? !!(sub && sub.i === i) : undefined}
      disabled={it.disabled} data-danger={it.danger} data-active={active === i || !!(sub && sub.i === i)}
      onPointerEnter={e => e.pointerType !== 'touch' && hover(it, i)} onClick={() => pick(it, i)}>
      {checks && !it.quick && <span className="nc-mi-slot">{it.checked && <Icon name="check" size={16} style={{ color: 'var(--mint)' }} />}</span>}
      {it.icon && <Icon name={it.icon} size={it.quick ? 20 : 18} tone="duotone" />}
      <span className={it.quick ? '' : 'nc-mi-label nc-trunc'}>{it.label}</span>
      {it.shortcut && !it.quick && <span className="nc-mi-end text-caption">{it.shortcut}</span>}
      {it.items && <span className="nc-mi-end"><Icon name="caret-right" size={14} /></span>}
    </button>;
  };
  let n = 0;
  return <Fragment>
    <Portal><div ref={ref} className="nc-menu nc-glass-raised" role="menu" aria-label={labelledBy} tabIndex={-1} onKeyDown={key}
      style={{ ...(pos || { left: 0, top: 0 }), visibility: pos ? 'visible' : 'hidden' }} onContextMenu={e => e.preventDefault()}
      onPointerEnter={onEnter}>
      {items.map((it, k) => it.type === 'separator' ? (n++, <hr key={k} role="separator" />)
        : it.type === 'heading' ? (n++, <div key={k} className="nc-menu-head text-caption">{it.label}</div>)
        : it.type === 'quick' ? <div key={k} className="nc-menu-quick" role="group">{it.items.map(q => Item({ ...q, quick: true }, n++))}</div>
        : Item(it, n++))}
    </div></Portal>
    {sub && flat[sub.i] && <MenuPanel key={sub.i} items={flat[sub.i].items} at={sub.at} level={level + 1} labelledBy={flat[sub.i].label}
      autoFocus={sub.focus} initialPath={sub.path} onClose={onClose} onEnter={() => clearTimeout(timer.current)}
      onBack={() => { const i = sub.i; setSub(null); go(i); }} />}
  </Fragment>;
}

export function Menu({ items, at, onClose, label, initialPath, trigger }) {
  const prev = useRef(document.activeElement);
  const close = useRef(onClose); close.current = onClose;
  const done = refocus => { if (refocus && prev.current && prev.current.focus) prev.current.focus({ preventScroll: true }); close.current(); };
  useEffect(() => {
    const out = e => { if (trigger && trigger.contains(e.target)) return; if (!(e.target.closest && e.target.closest('.nc-menu'))) close.current(); };
    const gone = () => close.current();
    document.addEventListener('pointerdown', out, true); window.addEventListener('resize', gone); window.addEventListener('blur', gone);
    return () => { document.removeEventListener('pointerdown', out, true); window.removeEventListener('resize', gone); window.removeEventListener('blur', gone); };
  }, []);
  return <MenuPanel items={items} at={at} labelledBy={label} onClose={done} autoFocus={!initialPath} initialPath={initialPath} />;
}

export function ContextMenu({ items, label = 'Context menu', children, className, style, defaultOpen, ...p }) {
  const [at, setAt] = useState(defaultOpen || null);
  return <Fragment>
    <div className={className} style={style} {...p} onContextMenu={e => {
      e.preventDefault();
      const kb = e.clientX === 0 && e.clientY === 0;
      setAt(kb ? { rect: e.target.getBoundingClientRect() } : { x: e.clientX, y: e.clientY });
    }}>{children}</div>
    {at && <Menu key={`${at.x},${at.y}`} items={typeof items === 'function' ? items() : items} at={at} label={label} initialPath={at.path} onClose={() => setAt(null)} />}
  </Fragment>;
}

/* shared: any trigger that opens a menu below itself */
function useMenu(items, label) {
  const [at, setAt] = useState(null);
  return [{
    'aria-haspopup': 'menu', 'aria-expanded': !!at,
    onClick: e => setAt(at ? null : { rect: e.currentTarget.getBoundingClientRect(), el: e.currentTarget }),
    onKeyDown: e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt({ rect: e.currentTarget.getBoundingClientRect(), el: e.currentTarget }); } },
  }, at && <Menu items={items} at={at} trigger={at.el} label={label} onClose={() => setAt(null)} />];
}

/* ---------- buttons ---------- */
export function Button({ variant = 'secondary', size = 'md', icon, menu, children, pressed, className, ...p }) {
  const [trig, pop] = useMenu(menu || [], typeof children === 'string' ? children : undefined);
  return <Fragment><button type="button" className={cx('nc-btn text-strong', className)} data-variant={variant} data-size={size} aria-pressed={pressed} {...p} {...(menu ? trig : {})}>
    {icon && <Icon name={icon} size={18} />}{children}{menu && <Icon name="caret-down" size={13} style={{ marginRight: -3 }} />}</button>{pop}</Fragment>;
}
export function IconButton({ icon, label, variant = 'quiet', size = 'md', shortcut, menu, pressed, className, ...p }) {
  const [trig, pop] = useMenu(menu || [], label);
  return <Fragment><Tooltip label={label} shortcut={shortcut}><button type="button" className={cx('nc-btn', className)} data-icononly="true" data-variant={variant} data-size={size} aria-label={label} aria-pressed={pressed} {...p} {...(menu ? trig : {})}>
    <Icon name={icon} size={size === 'sm' ? 16 : 19} tone="line" /></button></Tooltip>{pop}</Fragment>;
}
export function SplitButton({ children, menu, menuLabel = 'More options', variant, icon, onClick }) {
  const [trig, pop] = useMenu(menu, menuLabel);
  return <span className="nc-split"><Button variant={variant} icon={icon} onClick={onClick}>{children}</Button>
    <button type="button" className="nc-btn" data-variant={variant || 'secondary'} data-icononly="true" aria-label={menuLabel} {...trig}><Icon name="caret-down" size={13} /></button>{pop}</span>;
}

export function Tooltip({ label, shortcut, children, open }) {
  const ref = useRef(null), t = useRef(0), [at, setAt] = useState(null);
  const show = d => { clearTimeout(t.current); t.current = setTimeout(() => { if (ref.current) { const r = ref.current.getBoundingClientRect(); setAt({ x: r.left + r.width / 2, y: r.bottom + 8, top: r.top }); } }, d); };
  const hide = () => { clearTimeout(t.current); if (!open) setAt(null); };
  useEffect(() => { if (open) show(0); return () => clearTimeout(t.current); }, [open]);
  const tip = useRef(null);
  useLayoutEffect(() => { if (!at || !tip.current) return; const el = tip.current, w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.max(6, Math.min(at.x - w / 2, window.innerWidth - w - 6)) + 'px';
    el.style.top = (at.y + h > window.innerHeight - 6 ? at.top - h - 8 : at.y) + 'px'; }, [at]);
  return <span ref={ref} className="nc-tipwrap" onPointerEnter={e => e.pointerType !== 'touch' && show(450)} onPointerLeave={hide} onPointerDown={hide}
    onFocus={e => e.target.matches(':focus-visible') && show(0)} onBlur={hide}>{children}
    {at && <Portal><div ref={tip} role="tooltip" className="nc-tooltip nc-glass-raised text-caption">{label}{shortcut && <Kbd>{shortcut}</Kbd>}</div></Portal>}</span>;
}

/* ---------- fields ---------- */
export function TextField({ label, icon, hint, error, soft, end, inputRef, style, hideLabel, ...p }) {
  const id = useId();
  return <label className="nc-field" style={style}>{label && !hideLabel && <span className="text-label">{label}</span>}
    <span className="nc-input" data-invalid={!!error} data-soft={soft}>{icon && <Icon name={icon} size={17} />}
      <input ref={inputRef} aria-label={hideLabel ? label : undefined} aria-invalid={!!error} aria-describedby={hint || error ? id : undefined} {...p} />{end}</span>
    {(error || hint) && <span id={id} className="nc-hint text-caption" data-invalid={!!error}>{error && <Icon name="warning-circle" size={15} />}{error || hint}</span>}</label>;
}
export function TextArea({ label, hideLabel, hint, error, areaRef, rows = 6, style, ...p }) {
  const id = useId();
  return <label className="nc-field" style={style}>{label && !hideLabel && <span className="text-label">{label}</span>}
    <span className="nc-input nc-area" data-invalid={!!error}><textarea ref={areaRef} rows={rows} className="text-body" aria-label={hideLabel ? label : undefined} aria-invalid={!!error} aria-describedby={hint || error ? id : undefined} {...p} /></span>
    {(error || hint) && <span id={id} className="nc-hint text-caption" data-invalid={!!error}>{error && <Icon name="warning-circle" size={15} />}{error || hint}</span>}</label>;
}
export const SearchField = ({ label = 'Search', shortcut, ...p }) =>
  <TextField soft hideLabel label={label} icon="magnifying-glass" type="search" placeholder={label} end={shortcut && <Kbd>{shortcut}</Kbd>} {...p} />;
export function Select({ label, options, value, onChange, icon, style }) {
  const id = useId(), cur = options.find(o => o.value === value) || options[0];
  const [trig, pop] = useMenu(options.map(o => ({ id: o.value, label: o.label, icon: o.icon, hue: o.hue, radio: true, checked: o.value === cur.value, onSelect: () => onChange && onChange(o.value) })), label);
  const ic = cur.icon || icon;
  return <div className="nc-field" style={style}><span id={id} className="text-label">{label}</span>
    <button type="button" className="nc-input" aria-labelledby={`${id} ${id}v`} {...trig}>{ic && <span data-hue={cur.hue || 'neutral'} style={{ color: 'var(--hue)', display: 'flex' }}><Icon name={ic} size={18} tone="duotone" /></span>}
      <span id={id + 'v'} className="nc-grow nc-trunc text-body">{cur.label}</span><Icon name="caret-down" size={13} /></button>{pop}</div>;
}
export function Checkbox({ label, indeterminate, hideLabel, ...p }) {
  const ref = useRef(null); useEffect(() => { ref.current.indeterminate = !!indeterminate; }, [indeterminate]);
  return <label className="nc-check"><input ref={ref} type="checkbox" aria-label={hideLabel ? label : undefined} {...p} /><i><Icon name={indeterminate ? 'minus' : 'check'} size={13} /></i>{!hideLabel && <span>{label}</span>}</label>;
}
export const Switch = ({ label, ...p }) => <label className="nc-check" data-switch="true"><input type="checkbox" role="switch" {...p} /><i /><span>{label}</span></label>;
export function Segmented({ label, options, value, onChange }) {
  const key = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault();
    const i = (options.findIndex(o => o.value === value) + d + options.length) % options.length; onChange(options[i].value); e.currentTarget.children[i].focus(); };
  return <div className="nc-seg" role="radiogroup" aria-label={label} onKeyDown={key}>{options.map(o =>
    <button key={o.value} type="button" role="radio" className="text-label" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} onClick={() => onChange(o.value)}>{o.icon && <Icon name={o.icon} size={16} />}{o.label}</button>)}</div>;
}
export const Progress = ({ value, max = 100, hue = 'mint', label }) =>
  <div className="nc-progress" data-hue={hue} role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}><i style={{ width: `${Math.max(0, Math.min(100, value / max * 100))}%` }} /></div>;

/* ---------- windows ---------- */
export function TitleBar({ icon, hue, title, meta, actions, onExpand, expanded, onClose, closeLabel = 'Close', id, ...p }) {
  return <header className="nc-titlebar" data-hue={hue} {...p}>{icon && <IconTile name={icon} hue={hue} size={26} />}
    <h2 id={id} className="text-strong nc-trunc">{title}</h2>{meta && <span className="nc-muted text-caption nc-trunc">{meta}</span>}
    <div className="nc-titlebar-actions" onPointerDown={e => e.stopPropagation()}>{actions}
      {onExpand && <IconButton size="sm" className="nc-winctl" icon={expanded ? 'corners-in' : 'corners-out'} label={expanded ? 'Restore' : 'Expand'} onClick={onExpand} />}
      {onClose && <IconButton size="sm" className="nc-winclose" icon="x" label={closeLabel} onClick={onClose} />}</div></header>;
}
export function Window({ icon, hue = 'mint', title, meta, actions, onExpand, expanded, onClose, active, footer, compactFooter, flush, children, className, style }) {
  const id = useId();
  return <section className={cx('nc-window nc-glass', className)} data-hue={hue} data-active={active} aria-labelledby={id} style={style}>
    <TitleBar {...{ icon, hue, title, meta, actions, onExpand, expanded, onClose, id }} />
    <div className="nc-window-body" data-flush={flush}>{children}</div>{footer && <footer className="nc-window-foot" data-compact={compactFooter}>{footer}</footer>}</section>;
}
export function Dialog({ open, onClose, icon, hue = 'mint', title, children, footer, width = 460, contained, draggable = true, closeLabel }) {
  const id = useId(), box = useRef(null), prev = useRef(null), drag = useRef(null), [off, setOff] = useState([0, 0]);
  useEffect(() => {
    if (!open || contained) return;
    prev.current = document.activeElement; setOff([0, 0]);
    const f = box.current.querySelector('[autofocus],.nc-window-body :is(input,textarea,button),.nc-window-foot button'); (f || box.current).focus({ preventScroll: true });
    return () => prev.current && prev.current.focus && prev.current.focus({ preventScroll: true });
  }, [open]);
  if (!open) return null;
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose && onClose(); }
    if (e.key === 'Tab') { const f = [...box.current.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')].filter(x => x.tabIndex >= 0); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } }
  };
  const move = draggable ? {
    onPointerDown: e => { const r = box.current.getBoundingClientRect(); drag.current = { x: e.clientX, y: e.clientY, off, r }; e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove: e => { const d = drag.current; if (!d) return; const dx = Math.max(-d.r.left, Math.min(window.innerWidth - d.r.right, e.clientX - d.x)), dy = Math.max(-d.r.top, Math.min(window.innerHeight - d.r.top - 42, e.clientY - d.y)); setOff([d.off[0] + dx, d.off[1] + dy]); },
    onPointerUp: () => { drag.current = null; }, onPointerCancel: () => { drag.current = null; },
  } : {};
  const el = <div className="nc-veil" data-contained={contained} onKeyDown={key}>
    <section ref={box} role="dialog" aria-modal={contained ? undefined : true} aria-labelledby={id} tabIndex={-1} className="nc-window nc-dialog nc-glass-raised" data-hue={hue} style={{ maxWidth: width, translate: `${off[0]}px ${off[1]}px` }}>
      <TitleBar {...{ icon, hue, title, onClose, closeLabel, id }} {...move} /><div className="nc-window-body">{children}</div>{footer && <footer className="nc-window-foot">{footer}</footer>}</section></div>;
  return contained ? el : <Portal>{el}</Portal>;
}

/* ---------- object card ---------- */
export function ObjectCard({ icon, hue, title, meta, pills, children, selected, onClick }) {
  const inner = <Fragment><IconTile name={icon} hue={hue} size={48} /><span className="nc-card-body"><span className="text-strong nc-trunc">{title}</span>
    {meta && <span className="nc-muted text-caption nc-trunc">{meta}</span>}{pills && <span className="nc-card-pills">{pills}</span>}{children}</span></Fragment>;
  return onClick ? <button type="button" className="nc-card nc-glass" data-hue={hue} aria-pressed={selected} onClick={onClick}>{inner}</button> : <div className="nc-card nc-glass" data-hue={hue}>{inner}</div>;
}

/* ---------- ribbon ---------- */
function RibbonCommand({ item, large }) {
  const [trig, pop] = useMenu(item.menu || [], item.label);
  return <Fragment><button type="button" className={large ? 'nc-rlarge text-label' : 'nc-rsmall text-label'} data-hue={item.hue || (item.pressed ? 'mint' : 'neutral')} disabled={item.disabled} aria-pressed={item.pressed}
    aria-label={item.hideLabel ? item.label : undefined} title={item.shortcut ? `${item.label} (${item.shortcut})` : undefined} onClick={item.onSelect} {...(item.menu ? trig : {})}>
    <Icon name={item.icon} size={large ? 34 : 18} tone="duotone" />{!item.hideLabel && <span>{item.label}{item.menu && <Icon name="caret-down" size={11} />}</span>}</button>{pop}</Fragment>;
}
export function Ribbon({ tabs, start, end, defaultTab, defaultCollapsed = false, label = 'Commands' }) {
  const id = useId(), [tab, setTab] = useState(defaultTab || tabs[0].id), [shut, setShut] = useState(defaultCollapsed), list = useRef(null);
  const cur = tabs.find(t => t.id === tab) || tabs[0];
  // a contextual tab that goes away is forgotten: coming back to its object must not jump to it
  useEffect(() => { if (cur.id !== tab) setTab(cur.id); }, [cur.id, tab]);
  const key = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = (tabs.indexOf(cur) + d + tabs.length) % tabs.length; setTab(tabs[i].id); list.current.children[i].focus(); };
  return <div className="nc-ribbon nc-glass-bar"><div className="nc-ribbon-tabs">{start}
      <div role="tablist" aria-label={label} ref={list} onKeyDown={key}>{tabs.map(t => <button key={t.id} id={`${id}-${t.id}`} type="button" role="tab" className="nc-rtab text-label" data-hue={t.hue || 'mint'} data-contextual={t.contextual}
        aria-selected={t === cur} aria-controls={`${id}-p`} tabIndex={t === cur ? 0 : -1} onClick={() => { setTab(t.id); if (shut) setShut(false); }} onDoubleClick={() => setShut(true)}>{t.label}</button>)}</div>
      <span className="nc-grow" />{end}<IconButton size="sm" icon={shut ? 'caret-down' : 'caret-up'} label={shut ? 'Show ribbon' : 'Collapse ribbon'} aria-expanded={!shut} onClick={() => setShut(!shut)} /></div>
    {!shut && <div id={`${id}-p`} role="tabpanel" aria-labelledby={`${id}-${cur.id}`} className="nc-ribbon-panel">{cur.groups.map(g =>
      <div key={g.id || g.label} className="nc-rgroup" role="group" aria-label={g.label}><div className="nc-rgroup-items">{g.items.map((it, i) =>
        it.kind === 'stack' ? <div key={i} className="nc-rstack">{it.items.map(s => <RibbonCommand key={s.label} item={s} />)}</div>
        : it.kind === 'custom' ? <div key={i} className="nc-rcustom">{it.render()}</div>
        : <RibbonCommand key={it.label} item={it} large />)}</div><div className="nc-rgroup-label text-caption">{g.label}</div></div>)}</div>}
  </div>;
}

/* ---------- application frame ---------- */
export function AppFrame({ topBar, ribbon, statusBar, aside, asideWidth = 300, asideSide = 'right', asideFill = false, asideOpen = true, asideLabel, children, drift, className, style }) {
  // the aside sits in the DOM where it is seen, so Tab follows the eye
  const side = aside && asideOpen && <aside className="nc-aside" data-fill={asideFill} aria-label={asideLabel} style={{ width: asideWidth }}>{aside}</aside>;
  return <Backdrop className={cx('nc-frame', className)} drift={drift} style={style}><div className="nc-chrome nc-glass-bar">{topBar}{ribbon}</div>
    <div className="nc-desk" data-side={asideSide}>{asideSide === 'left' && side}<main className="nc-main">{children}</main>{asideSide !== 'left' && side}</div>{statusBar}</Backdrop>;
}
/* AppFrame with a full-height aside on the left, for apps where you pick on the left and work on the right */
export const NavFrame = p => <AppFrame asideSide="left" asideFill {...p} />;
export function Pagination({ page, pageSize, total, onPage, noun = 'items' }) {
  const last = Math.max(1, Math.ceil(total / pageSize)), from = total ? (page - 1) * pageSize + 1 : 0;
  return <nav className="nc-pager text-caption nc-num" aria-label="Pages"><span className="nc-muted" aria-live="polite">{from}–{Math.min(total, page * pageSize)} of {total.toLocaleString()} {noun}</span><span className="nc-grow" />
    <IconButton size="sm" icon="caret-left" label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} /><span>Page {page} of {last}</span>
    <IconButton size="sm" icon="caret-right" label="Next page" disabled={page >= last} onClick={() => onPage(page + 1)} /></nav>;
}
export function TopBar({ app, onLauncher, launcherOpen, nav, current, onNavigate, end }) {
  return <header className="nc-topbar nc-glass-bar" data-hue={app.hue}>
    <IconButton icon="squares-four" label="All apps" onClick={onLauncher} aria-expanded={launcherOpen} />
    <IconTile name={app.icon} hue={app.hue} size={32} /><span className="text-heading nc-hide-sm">{app.name}</span>
    {nav && <nav className="nc-topnav" aria-label={app.name}>{nav.map(n => <button key={n.id} type="button" className="text-label" aria-current={n.id === current ? 'page' : undefined} onClick={() => onNavigate && onNavigate(n.id)}>{n.icon && <Icon name={n.icon} size={18} tone="duotone" />}{n.label}{n.dot && <Dot hue={n.dot} label="Has updates" />}</button>)}</nav>}
    <span className="nc-grow" />{end}</header>;
}
export const StatusBar = ({ children, end }) => <footer className="nc-statusbar nc-glass-bar text-caption nc-num">{children}<span className="nc-grow" />{end}</footer>;

export function Launcher({ open, onClose, onOpenApp, groups, title = 'All apps', contained }) {
  const [q, setQ] = useState(''), box = useRef(null), input = useRef(null);
  useEffect(() => { if (open && !contained) { const p = document.activeElement; setQ(''); input.current.focus({ preventScroll: true }); return () => p && p.focus && p.focus({ preventScroll: true }); } }, [open]);
  if (!open) return null;
  const s = q.trim().toLowerCase(), shown = groups.map(g => ({ ...g, apps: g.apps.filter(a => a.name.toLowerCase().includes(s)) })).filter(g => g.apps.length);
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); return onClose && onClose(); }
    if (e.key === 'Enter' && e.target === input.current && shown.length) return onOpenApp && onOpenApp(shown[0].apps[0]);
    const v = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key]; if (!v) return;
    const inField = e.target === input.current; if (inField && v[0]) return;
    const all = [...box.current.querySelectorAll('.nc-app')], c = r => [r.left + r.width / 2, r.top + r.height / 2];
    e.preventDefault(); if (inField) return v[1] > 0 && all[0] && all[0].focus();
    const from = c(e.target.getBoundingClientRect()); let best = null, bd = 1e9;
    all.forEach(el => { const p = c(el.getBoundingClientRect()), dx = p[0] - from[0], dy = p[1] - from[1], f = dx * v[0] + dy * v[1]; if (f < 8) return; const side = Math.abs(v[0] ? dy : dx), d = f + side * 3; if (v[0] && side > 20) return; if (d < bd) { bd = d; best = el; } });
    if (best) best.focus(); else if (v[1] < 0) input.current.focus();
  };
  const el = <div ref={box} className="nc-launcher" data-contained={contained} role="dialog" aria-modal={contained ? undefined : true} aria-label={title} onKeyDown={key} onClick={e => e.target === e.currentTarget && onClose && onClose()}>
    <div className="nc-launcher-in"><div className="nc-launcher-head"><h1 className="text-display nc-grow">{title}</h1><SearchField label="Find an app" inputRef={input} value={q} onChange={e => setQ(e.target.value)} />
      {onClose && <IconButton icon="x" label="Close" shortcut="Esc" onClick={onClose} />}</div>
      {shown.map(g => <section key={g.label} className="nc-launcher-group"><h2 className="text-strong">{g.label}</h2><div className="nc-launcher-grid">{g.apps.map(a =>
        <button key={a.id || a.name} type="button" className="nc-app" onClick={() => onOpenApp && onOpenApp(a)}><IconTile name={a.icon} hue={a.hue} size={72} halo /><span className="text-label">{a.name}</span>
          {a.badge && <Pill hue={a.hue} solid>{a.badge}</Pill>}</button>)}</div></section>)}
      {!shown.length && <p className="nc-muted text-body">No app is called “{q}”.</p>}</div></div>;
  return contained ? el : <Portal>{el}</Portal>;
}

/* ---------- tree ---------- */
const treePath = (nodes, id, trail = []) => { for (const n of nodes) { if (n.id === id) return trail; const p = n.items && treePath(n.items, id, [...trail, n.id]); if (p) return p; } return null; };
const flatten = (nodes, open, level = 1, parent = null, out = []) => {
  nodes.forEach((node, i) => { const isOpen = !!node.items && open.includes(node.id); out.push({ node, level, parent, pos: i + 1, size: nodes.length, isOpen }); if (isOpen) flatten(node.items, open, level + 1, node.id, out); });
  return out;
};
/* A node with `items` is a branch: it opens and closes. A node without is a leaf: it can be selected. */
export function TreeView({ label, items, selected = null, onSelect, expanded, defaultExpanded = [], onExpandedChange, menu }) {
  const path = selected == null ? [] : treePath(items, selected) || [];
  const [own, setOwn] = useState(() => [...new Set([...defaultExpanded, ...path])]);
  const [cursor, setCursor] = useState(selected), [ctx, setCtx] = useState(null);
  const box = useRef(null), els = useRef({}), typed = useRef({ s: '', t: 0 });
  const open = expanded || own, rows = flatten(items, open);
  const setOpen = next => { if (!expanded) setOwn(next); onExpandedChange && onExpandedChange(next); };
  const at = rows.find(r => r.node.id === cursor) || rows.find(r => r.node.id === selected) || rows[0];

  // scrolls the tree only, never the page around it
  const reveal = el => { const b = box.current, r = el.getBoundingClientRect(), o = b.getBoundingClientRect(), k = o.height / b.offsetHeight || 1;
    if (r.top < o.top + 6) b.scrollTop -= (o.top + 6 - r.top) / k; else if (r.bottom > o.bottom - 6) b.scrollTop += (r.bottom - o.bottom + 6) / k; };
  const focus = id => { setCursor(id); const el = els.current[id]; if (el) { el.focus({ preventScroll: true }); reveal(el); } };
  // a selection made elsewhere opens the branches that lead to it
  useEffect(() => { if (selected == null) return; const miss = path.filter(p => !open.includes(p)); if (miss.length) setOpen([...open, ...miss]); }, [selected]);
  const seen = useRef(null); // reveal each new selection once: opening other branches must not pull the scroll back
  useEffect(() => { const el = els.current[selected]; if (el && seen.current !== selected) { seen.current = selected; reveal(el); } });

  const toggle = id => setOpen(open.includes(id) ? open.filter(x => x !== id) : [...open, id]);
  const act = n => { if (n.disabled) return; n.items ? toggle(n.id) : onSelect && onSelect(n); };
  const key = e => {
    if (!at || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = rows.indexOf(at), n = at.node, k = e.key, to = r => r && focus(r.node.id);
    if (k === 'ArrowDown') to(rows[i + 1]);
    else if (k === 'ArrowUp') to(rows[i - 1]);
    else if (k === 'Home') to(rows[0]);
    else if (k === 'End') to(rows[rows.length - 1]);
    else if (k === 'ArrowRight') { if (n.items && !n.disabled) { if (!at.isOpen) toggle(n.id); else if (n.items.length) to(rows[i + 1]); } }
    else if (k === 'ArrowLeft') { if (at.isOpen) toggle(n.id); else if (at.parent != null) focus(at.parent); }
    else if (k === 'Enter' || k === ' ') act(n);
    else if (k === '*') { const sib = rows.filter(r => r.parent === at.parent && r.node.items && !r.node.disabled).map(r => r.node.id); setOpen([...new Set([...open, ...sib])]); }
    else if (k.length === 1) {
      const now = Date.now(), fresh = now - typed.current.t > 600; typed.current = { s: (fresh ? '' : typed.current.s) + k.toLowerCase(), t: now };
      const from = fresh ? i + 1 : i; to([...rows.slice(from), ...rows.slice(0, from)].find(r => r.node.label.toLowerCase().startsWith(typed.current.s)));
    } else return;
    e.preventDefault();
  };
  const context = (e, n) => {
    e.preventDefault(); // no browser menu over the app, also on nodes without one
    const m = n.menu !== undefined ? n.menu : menu, list = typeof m === 'function' ? m(n) : m;
    if (!list || !list.length) return setCtx(null);
    setCursor(n.id); const el = els.current[n.id]; el.focus({ preventScroll: true });
    setCtx({ id: n.id, label: n.label, items: list, ...(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { rect: el.getBoundingClientRect() }) });
  };
  return <Fragment>
    <div ref={box} className="nc-tree" role="tree" aria-label={label} onKeyDown={key}>{rows.map(({ node: n, level, pos, size, isOpen }) => {
      const branch = !!n.items, on = !branch && n.id === selected;
      return <div key={n.id} ref={el => { if (el) els.current[n.id] = el; else delete els.current[n.id]; }} role="treeitem" className="nc-node text-label" data-hue={n.hue || 'neutral'}
        aria-level={level} aria-posinset={pos} aria-setsize={size} aria-expanded={branch ? isOpen : undefined} aria-selected={branch ? undefined : on} aria-disabled={n.disabled || undefined}
        tabIndex={at && at.node === n ? 0 : -1} data-holds={branch && !isOpen && path.includes(n.id)} data-context={!!ctx && ctx.id === n.id}
        onFocus={() => setCursor(n.id)} onClick={() => act(n)} onContextMenu={e => context(e, n)}
        onPointerEnter={e => { const t = e.currentTarget.querySelector('.nc-node-label'); t.title = t.scrollWidth > t.clientWidth ? n.label : ''; }}>
        <i className="nc-node-guides" style={{ width: (level - 1) * 18 }} />
        <span className="nc-node-chev">{branch && <Icon name="caret-right" size={12} />}</span>
        {n.icon && <Icon className="nc-node-icon" name={isOpen && n.iconOpen ? n.iconOpen : n.icon} size={18} tone="duotone" />}
        <span className="nc-node-label nc-trunc">{n.label}</span>{n.meta != null && <span className="nc-node-meta text-caption nc-num">{n.meta}</span>}</div>;
    })}</div>
    {ctx && <Menu key={`${ctx.id},${ctx.x},${ctx.y}`} items={ctx.items} at={ctx} label={ctx.label} onClose={() => setCtx(null)} />}
  </Fragment>;
}

/* ---------- markdown ---------- */
/* Shared by the ribbon, the editor and the view. The app keeps the text itself. */
export function useMarkdownEditor() {
  const area = useRef(null), scroll = useRef(0), hold = useRef(null), [state, setState] = useState({ line: 1, column: 1, heading: 0 });
  if (!hold.current) {
    const sync = () => { const t = area.current; if (!t) return; const n = MD.stateAt(t.value, t.selectionStart, t.selectionEnd); setState(o => JSON.stringify(o) === JSON.stringify(n) ? o : n); };
    // typed in through the browser, so that Ctrl+Z also undoes what the ribbon did
    const apply = r => { const t = area.current; if (!r) return t.focus({ preventScroll: true });
      t.focus({ preventScroll: true });
      if (t.value.slice(r.from, r.to) !== r.text) {
        t.setSelectionRange(r.from, r.to);
        const ok = r.text ? document.execCommand('insertText', false, r.text) : document.execCommand('delete');
        if (!ok) { t.setRangeText(r.text, r.from, r.to, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); }
      }
      t.setSelectionRange(r.s, r.e); sync(); };
    const run = (name, arg) => { const t = area.current; if (!t || t.readOnly || t.disabled) return; const v = t.value, s = t.selectionStart, e = t.selectionEnd;
      if (name === 'undo' || name === 'redo') { t.focus({ preventScroll: true }); document.execCommand(name); return sync(); }
      apply(['bold', 'italic', 'strike', 'code'].includes(name) ? MD.inline(v, s, e, name) : name === 'heading' ? MD.heading(v, s, e, arg) : name === 'list' ? MD.list(v, s, e, arg) : name === 'quote' ? MD.quote(v, s, e)
        : name === 'indent' ? MD.indent(v, s, e) : name === 'outdent' ? MD.indent(v, s, e, true) : name === 'link' ? MD.link(v, s, e) : name === 'image' ? MD.link(v, s, e, true) : name === 'codeBlock' ? MD.codeBlock(v, s, e)
        : name === 'rule' ? MD.rule(v, e) : name === 'newTable' ? MD.newTable(v, e, arg) : name === 'table' ? MD.table(v, s, arg) : name === 'align' ? MD.table(v, s, 'align', arg) : null); };
    hold.current = { area, scroll, sync, apply, run, focus: () => area.current && area.current.focus({ preventScroll: true }) };
  }
  return { ...hold.current, state };
}
// where the reader was, as a fraction, so editing and reading open at about the same place
const keepPlace = ref => ({ save: e => { const t = e.currentTarget; if (ref && t.clientHeight) ref.current = t.scrollTop / Math.max(1, t.scrollHeight - t.clientHeight); }, load: t => { if (ref && t) t.scrollTop = ref.current * (t.scrollHeight - t.clientHeight); } });

export function MarkdownEditor({ value, onChange, editor, label = 'Text', placeholder = 'Start writing', readOnly, hidden, autoFocus, spellCheck = true }) {
  const mine = useMarkdownEditor(), ed = editor || mine, place = keepPlace(ed.scroll);
  useLayoutEffect(() => { if (!hidden) place.load(ed.area.current); }, [hidden]);
  useEffect(() => { if (autoFocus) { ed.focus(); ed.sync(); }
    const moved = () => document.activeElement === ed.area.current && ed.sync(); // Chrome and Safari tell the document, Firefox the field
    const t = ed.area.current; document.addEventListener('selectionchange', moved); t.addEventListener('selectionchange', moved);
    return () => { document.removeEventListener('selectionchange', moved); t.removeEventListener('selectionchange', moved); }; }, []);
  const key = e => {
    if (e.nativeEvent.isComposing || readOnly) return; const t = e.currentTarget, k = e.key.toLowerCase(), a = [t.value, t.selectionStart, t.selectionEnd];
    // not with Alt: AltGr arrives as Ctrl+Alt and types characters
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && { b: 1, i: 1, k: 1 }[k]) { e.preventDefault(); return ed.run({ b: 'bold', i: 'italic', k: 'link' }[k]); }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const r = k === 'enter' && !e.shiftKey ? MD.enter(...a) : k === 'tab' ? (a[1] === a[2] || !a[0].slice(a[1], a[2]).includes('\n') ? MD.table(a[0], a[1], e.shiftKey ? 'previous' : 'next') : null) || MD.indent(...a, e.shiftKey) : null;
    if (r) { e.preventDefault(); ed.apply(r); }
  };
  return <textarea ref={ed.area} className="nc-md-edit text-source" hidden={hidden} aria-label={label} placeholder={placeholder} value={value} readOnly={readOnly} spellCheck={spellCheck}
    onChange={e => { onChange && onChange(e.target.value); ed.sync(); }} onSelect={ed.sync} onKeyDown={key} onScroll={place.save} />;
}

/* The parser's tokens become React elements, never an HTML string, so text from others cannot run anything. */
const entity = t => /&(#\w+|\w+);/.test(t) ? t.replace(/&(#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi, m => new DOMParser().parseFromString(m, 'text/html').documentElement.textContent) : t;
const safeUrl = (u, img) => { const s = (u || '').replace(/[\u0000-\u0020]/g, ''); const m = /^([a-z][a-z\d+.-]*):/i.exec(s); return !m || /^(https?|mailto|tel)$/i.test(m[1]) || (img && /^data:image\/(png|jpe?g|gif|webp);/i.test(s)) ? u : null; };
const plain = ts => (ts || []).map(t => t.tokens ? plain(t.tokens) : t.type === 'html' ? '' : entity(t.text || '')).join('');
const HEAD = [, 'text-display', 'text-title', 'text-heading', 'text-strong', 'text-strong', 'text-strong'];
export function MarkdownView({ value, label = 'Document', editor, resolveUrl, hidden }) {
  const box = useRef(null), pre = useId().replace(/\W/g, ''), place = keepPlace(editor && editor.scroll);
  const tokens = React.useMemo(() => lexer(value || '', { gfm: true }), [value]);
  useLayoutEffect(() => { if (!hidden) place.load(box.current); }, [hidden]);
  const url = (u, kind) => safeUrl(resolveUrl ? resolveUrl(u, kind) : u, kind === 'image'), used = {};
  const slug = t => { const s = t.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-'), n = used[s] = (used[s] || 0) + 1; return pre + (n > 1 ? `${s}-${n - 1}` : s); };
  const jump = e => { const h = decodeURIComponent(e.currentTarget.getAttribute('href').slice(1)), el = document.getElementById(pre + h); e.preventDefault(); if (el) { const b = box.current, k = b.getBoundingClientRect(); b.scrollTop += el.getBoundingClientRect().top - k.top - 24; el.focus({ preventScroll: true }); } };
  const all = (ts, key = '') => (ts || []).map((t, i) => one(t, key + i));
  const one = (t, k) => {
    const kids = () => t.tokens ? all(t.tokens, k + '.') : entity(t.text);
    switch (t.type) {
      case 'space': case 'def': return null;
      case 'heading': { const H = 'h' + t.depth; return <H key={k} id={slug(plain(t.tokens))} tabIndex={-1} className={HEAD[t.depth]}>{kids()}</H>; }
      case 'paragraph': return <p key={k}>{kids()}</p>;
      case 'text': return <Fragment key={k}>{kids()}</Fragment>;
      case 'escape': return t.text;
      case 'strong': return <strong key={k}>{kids()}</strong>;
      case 'em': return <em key={k}>{kids()}</em>;
      case 'del': return <del key={k}>{kids()}</del>;
      case 'codespan': return <code key={k}>{t.text}</code>;
      case 'br': return <br key={k} />;
      case 'hr': return <hr key={k} />;
      case 'blockquote': return <blockquote key={k}>{kids()}</blockquote>;
      case 'code': return <pre key={k} className="text-source" tabIndex={0} aria-label={t.lang ? `Code, ${t.lang}` : 'Code'}><code>{t.text}</code></pre>;
      case 'list': { const L = t.ordered ? 'ol' : 'ul'; return <L key={k} start={t.ordered && t.start !== 1 ? t.start : undefined}>{t.items.map((it, i) => <li key={i} data-task={it.task || undefined}>
        {it.task && <span className="nc-md-box" data-on={it.checked} role="img" aria-label={it.checked ? 'Done' : 'To do'}>{it.checked && <Icon name="check" size={13} />}</span>}{it.task ? <div>{all(it.tokens, `${k}.${i}.`)}</div> : all(it.tokens, `${k}.${i}.`)}</li>)}</L>; }
      case 'table': return <div key={k} className="nc-md-table" tabIndex={0} role="group" aria-label="Table"><table><thead><tr>{t.header.map((c, i) => <th key={i} style={{ textAlign: c.align || undefined }}>{all(c.tokens, `${k}h${i}.`)}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, j) => <tr key={j}>{r.map((c, i) => <td key={i} style={{ textAlign: c.align || undefined }}>{all(c.tokens, `${k}r${j}.${i}.`)}</td>)}</tr>)}</tbody></table></div>;
      case 'link': { const u = url(t.href, 'link'); return u == null ? <Fragment key={k}>{kids()}</Fragment> : u[0] === '#' ? <a key={k} href={u} title={t.title || undefined} onClick={jump}>{kids()}</a> : <a key={k} href={u} title={t.title || undefined} target="_blank" rel="noopener noreferrer">{kids()}</a>; }
      case 'image': { const u = url(t.href, 'image'); return u == null ? <span key={k} className="nc-muted">{t.text}</span> : <img key={k} src={u} alt={entity(t.text)} title={t.title || undefined} loading="lazy" />; }
      case 'html': return /^<br\s*\/?>\s*$/i.test(t.text) ? <br key={k} /> : /^\s*<\x21--[^]*-->\s*$/.test(t.text) ? null : t.block ? <p key={k}>{t.text}</p> : t.text;
      default: return t.raw || null;
    }
  };
  return <div ref={box} className="nc-md-view" hidden={hidden} role="document" aria-label={label} tabIndex={0} onScroll={place.save}><article className="nc-md text-prose">{all(tokens)}</article></div>;
}

/* Ribbon groups for a MarkdownEditor. Spread them in a tab, before or after groups of your own. */
export function markdownGroups(ed, { reading = false, onReading } = {}) {
  const s = reading ? {} : ed.state, b = (label, icon, args, pressed, more) => ({ label, icon, disabled: reading, pressed: pressed === undefined ? undefined : !!pressed, onSelect: () => ed.run(...args), ...more });
  const head = (n, label, icon) => ({ label, icon, radio: true, checked: (s.heading || 0) === n, onSelect: () => ed.run('heading', n) });
  return [
    onReading && { label: 'View', items: [{ label: 'Edit', icon: 'pencil-simple', hue: 'mint', pressed: !reading, onSelect: () => onReading(false) }, { label: 'Read', icon: 'book-open-text', hue: 'sky', pressed: reading, onSelect: () => onReading(true) }] },
    { label: 'Undo', items: [{ kind: 'stack', items: [b('Undo', 'arrow-u-up-left', ['undo'], undefined, { shortcut: 'Ctrl Z' }), b('Redo', 'arrow-u-up-right', ['redo'], undefined, { shortcut: 'Ctrl Y' })] }] },
    { label: 'Text', items: [{ label: 'Heading', icon: 'text-h', hue: 'iris', disabled: reading, pressed: !!s.heading, menu: [head(1, 'Heading 1', 'text-h-one'), head(2, 'Heading 2', 'text-h-two'), head(3, 'Heading 3', 'text-h-three'), { type: 'separator' }, head(0, 'Plain text', 'text-t')] },
      { kind: 'stack', items: [b('Bold', 'text-b', ['bold'], s.bold, { shortcut: 'Ctrl B' }), b('Italic', 'text-italic', ['italic'], s.italic, { shortcut: 'Ctrl I' }), b('Strike', 'text-strikethrough', ['strike'], s.strike)] }] },
    { label: 'Paragraph', items: [{ kind: 'stack', items: [b('Bullets', 'list-bullets', ['list', 'ul'], s.list === 'ul'), b('Numbers', 'list-numbers', ['list', 'ol'], s.list === 'ol'), b('Tasks', 'list-checks', ['list', 'task'], s.list === 'task')] }, { kind: 'stack', items: [b('Quote', 'quotes', ['quote'], s.quote), b('Inline code', 'code', ['code'], s.code), b('Code block', 'code-block', ['codeBlock'])] }] },
    { label: 'Insert', items: [{ label: 'Table', icon: 'table', hue: 'mint', disabled: reading || s.table, menu: [2, 3, 4, 5].map(n => ({ label: `${n} columns`, icon: 'columns', onSelect: () => ed.run('newTable', n) })) }, b('Link', 'link', ['link'], undefined, { hue: 'sky', shortcut: 'Ctrl K' }), { kind: 'stack', items: [b('Image', 'image', ['image']), b('Divider', 'minus', ['rule'])] }] },
  ].filter(Boolean);
}
/* Contextual tab: include it in `tabs` while the caret is in a table. Returns null otherwise. */
export function markdownTableTab(ed, { reading = false } = {}) {
  const s = ed.state; if (reading || !s.table) return null; const c = (label, icon, args, more) => ({ label, icon, onSelect: () => ed.run(...args), ...more });
  return { id: 'md-table', label: 'Table', hue: 'mint', contextual: true, groups: [
    { label: 'Add', items: [c('Row below', 'rows-plus-bottom', ['table', 'row'], { hue: 'mint' }), c('Column right', 'columns-plus-right', ['table', 'column'], { hue: 'mint' })] },
    { label: 'Align column', items: [{ kind: 'stack', items: ['left', 'center', 'right'].map(a => c({ left: 'Left', center: 'Centre', right: 'Right' }[a], 'text-align-' + a, ['align', a], { pressed: s.tableAlign === a })) }] },
    { label: 'Tidy', items: [c('Line up', 'broom', ['table', 'tidy'], { hue: 'butter' })] },
    { label: 'Remove', items: [{ kind: 'stack', items: [c('Row', 'trash', ['table', 'deleteRow'], { hue: 'coral', disabled: s.tableHead }), c('Column', 'trash', ['table', 'deleteColumn'], { hue: 'coral' })] }] }] };
}
export const countWords = MD.countWords;

/* ---------- calendar ---------- */
const CAL_TEXT = {
  en: { rest: 'Rest', remote: 'Remote work', away: 'Away from home', previous: 'Previous month', next: 'Next month', today: 'Today', note: 'Daily note', noteOf: 'Note for', write: 'Write anything about this day', saves: 'Saved when you close', done: 'Done', close: 'Close', hasNote: 'has a note' },
  es: { rest: 'Descanso', remote: 'Teletrabajo', away: 'Fuera de casa', previous: 'Mes anterior', next: 'Mes siguiente', today: 'Hoy', note: 'Nota diaria', noteOf: 'Nota del', write: 'Escribe lo que quieras sobre este día', saves: 'Se guarda al cerrar', done: 'Hecho', close: 'Cerrar', hasNote: 'tiene nota' },
};
const calText = locale => CAL_TEXT[locale.slice(0, 2)] || CAL_TEXT.en;
/* Lowest priority first: the last active mark gives the day its colour */
export const calendarMarks = (locale = 'en') => { const t = calText(locale); return [{ id: 'rest', label: t.rest, icon: 'coffee', hue: 'iris' }, { id: 'remote', label: t.remote, icon: 'laptop', hue: 'mint' }, { id: 'away', label: t.away, icon: 'suitcase-rolling', hue: 'apricot' }]; };
const weekendRest = day => CAL.isWeekend(day) ? ['rest'] : [];
/* Ids of the active marks of a day: what was set by hand, or else the default */
export function activeMarks(day, data, { marks = calendarMarks(), defaults = weekendRest } = {}) {
  const base = defaults(day); return marks.map(m => m.id).filter(id => data && data[id] !== undefined ? data[id] : base.includes(id));
}

function DayNote({ day, title, value, text, onDone }) {
  const area = useRef(null), [v, setV] = useState(value);
  useLayoutEffect(() => { const n = area.current.value.length; area.current.setSelectionRange(n, n); }, []);
  const done = () => onDone(v);
  return <Dialog open onClose={done} closeLabel={text.close} icon="note-pencil" hue="butter" title={title} width={520}
    footer={<Fragment><span className="nc-muted text-caption nc-grow">{text.saves}</span><Button variant="primary" onClick={done}>{text.done}</Button></Fragment>}>
    <TextArea areaRef={area} label={text.note} hideLabel rows={10} value={v} onChange={e => setV(e.target.value)} placeholder={text.write} /></Dialog>;
}

export function Calendar({ days = {}, onDayChange, month, defaultMonth, onMonthChange, locale = 'en-GB', weekStart = 1, marks = calendarMarks(locale), defaults = weekendRest, today = CAL.keyOf(new Date()), label }) {
  const text = calText(locale), [own, setOwn] = useState(defaultMonth || today.slice(0, 7)), shown = month || own;
  const [cursor, setCursor] = useState(today), [ctx, setCtx] = useState(null), [noteDay, setNoteDay] = useState(null);
  const els = useRef({}), wantFocus = useRef(false), id = useId();
  const weeks = CAL.monthWeeks(shown, weekStart), inMonth = d => d.slice(0, 7) === shown;
  const fmt = (o, d) => { const s = new Intl.DateTimeFormat(locale, o).format(CAL.toDate(d)); return s[0].toLocaleUpperCase(locale) + s.slice(1); };
  const plainDate = d => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(CAL.toDate(d));
  const show = m => { if (m === shown) return; if (!month) setOwn(m); onMonthChange && onMonthChange(m); };
  const on = d => activeMarks(d, days[d], { marks, defaults });
  const toggle = (d, m) => onDayChange && onDayChange(d, { [m]: !on(d).includes(m) });
  const stop = weeks.flat().includes(cursor) ? cursor : today.slice(0, 7) === shown ? today : shown + '-01';
  useEffect(() => { if (wantFocus.current && els.current[cursor]) { wantFocus.current = false; els.current[cursor].focus({ preventScroll: true }); els.current[cursor].scrollIntoView && reveal(els.current[cursor]); } });
  const reveal = el => { const b = el.closest('.nc-cal-grid'), r = el.getBoundingClientRect(), o = b.getBoundingClientRect(); if (r.top < o.top) b.scrollTop -= o.top - r.top + 8; else if (r.bottom > o.bottom) b.scrollTop += r.bottom - o.bottom + 8; };
  const go = d => { wantFocus.current = true; setCursor(d); show(d.slice(0, 7)); };
  const menuItems = d => { const a = on(d); return [{ type: 'heading', label: fmt({ weekday: 'long', day: 'numeric', month: 'long' }, d) }, ...marks.map(m => ({ id: m.id, label: m.label, icon: m.icon, hue: m.hue, checked: a.includes(m.id), onSelect: () => toggle(d, m.id) })), { type: 'separator' }, { label: text.note, icon: 'note-pencil', hue: 'butter', shortcut: 'Enter', onSelect: () => setNoteDay(d) }]; };
  const openMenu = (d, at) => { setCursor(d); els.current[d].focus({ preventScroll: true }); setCtx({ day: d, ...at }); };
  const key = (e, d) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const col = (CAL.toDate(d).getDay() - weekStart + 7) % 7, to = { ArrowLeft: () => CAL.addDays(d, -1), ArrowRight: () => CAL.addDays(d, 1), ArrowUp: () => CAL.addDays(d, -7), ArrowDown: () => CAL.addDays(d, 7), Home: () => CAL.addDays(d, -col), End: () => CAL.addDays(d, 6 - col), PageUp: () => CAL.addMonths(d, -1), PageDown: () => CAL.addMonths(d, 1) }[e.key];
    if (to) { e.preventDefault(); go(to()); } else if (e.key === 'Enter') { e.preventDefault(); setNoteDay(d); }
  };
  const month1 = shown + '-01', counts = weeks.flat().filter(inMonth).flatMap(on);
  return <Fragment><section className="nc-cal" aria-label={label} aria-labelledby={label ? undefined : id}>
    <header className="nc-cal-head"><h2 id={id} className="text-title" aria-live="polite">{fmt({ month: 'long', year: 'numeric' }, month1)}</h2>
      <div className="nc-cal-nav"><IconButton icon="caret-left" label={text.previous} onClick={() => show(CAL.addMonths(month1, -1).slice(0, 7))} /><Button size="sm" disabled={shown === today.slice(0, 7)} onClick={() => { setCursor(today); show(today.slice(0, 7)); }}>{text.today}</Button><IconButton icon="caret-right" label={text.next} onClick={() => show(CAL.addMonths(month1, 1).slice(0, 7))} /></div>
      <span className="nc-grow" /><ul className="nc-cal-legend text-caption">{marks.map(m => <li key={m.id} data-hue={m.hue}><Icon name={m.icon} size={17} tone="duotone" />{m.label}<span className="nc-num nc-muted">{counts.filter(c => c === m.id).length}</span></li>)}</ul></header>
    <div className="nc-cal-grid" role="grid" aria-labelledby={id} style={{ '--weeks': weeks.length }}>
      <div role="row" className="nc-cal-row">{weeks[0].map(d => <div key={d} role="columnheader" className="nc-cal-wd text-caption" aria-label={fmt({ weekday: 'long' }, d)}>{fmt({ weekday: 'short' }, d)}</div>)}</div>
      {weeks.map(w => <div key={w[0]} role="row" className="nc-cal-row">{w.map(d => {
        const a = on(d), top = marks.filter(m => a.includes(m.id)).pop(), note = ((days[d] && days[d].note) || '').trim(), num = CAL.toDate(d).getDate();
        return <div key={d} ref={el => { if (el) els.current[d] = el; else delete els.current[d]; }} role="gridcell" className="nc-day" data-hue={top ? top.hue : undefined} data-marked={!!top} data-out={!inMonth(d)} data-context={!!ctx && ctx.day === d}
          aria-current={d === today ? 'date' : undefined} aria-label={[plainDate(d), ...marks.filter(m => a.includes(m.id)).map(m => m.label), note && text.hasNote].filter(Boolean).join(', ')}
          tabIndex={d === stop ? 0 : -1} onFocus={() => setCursor(d)} onKeyDown={e => key(e, d)} onDoubleClick={e => !e.target.closest('button') && setNoteDay(d)}
          onClick={e => { if (!e.target.closest('button') && !e.currentTarget.querySelector('.nc-day-marks').offsetParent) openMenu(d, { x: e.clientX, y: e.clientY }); }}
          onContextMenu={e => { e.preventDefault(); openMenu(d, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { rect: e.currentTarget.getBoundingClientRect() }); }}>
          <span className="nc-day-top"><span className="nc-day-num text-strong nc-num">{num === 1 ? fmt({ day: 'numeric', month: 'short' }, d) : num}</span>
            {note && <Tooltip label={text.note}><button type="button" className="nc-day-btn" data-hue="butter" data-on="true" tabIndex={d === stop ? 0 : -1} aria-label={text.note} onClick={() => setNoteDay(d)}><Icon name="note-pencil" size={17} tone="duotone" /></button></Tooltip>}</span>
          <span className="nc-day-note text-caption">{note}</span>
          <span className="nc-day-few" aria-hidden="true">{marks.filter(m => a.includes(m.id)).map(m => <Icon key={m.id} name={m.icon} size={14} tone="duotone" />)}</span>
          <span className="nc-day-marks">{marks.map(m => { const act = a.includes(m.id); return <Tooltip key={m.id} label={m.label}><button type="button" className="nc-day-btn" data-hue={m.hue} data-on={act} aria-pressed={act} aria-label={m.label} tabIndex={d === stop ? 0 : -1} onClick={() => toggle(d, m.id)}><Icon name={m.icon} size={17} tone={act ? 'duotone' : 'line'} /></button></Tooltip>; })}</span></div>;
      })}</div>)}</div></section>
    {ctx && <Menu key={ctx.day + ctx.x + ctx.y} items={menuItems(ctx.day)} at={ctx} label={plainDate(ctx.day)} onClose={() => setCtx(null)} />}
    {noteDay && <DayNote key={noteDay} day={noteDay} text={text} title={`${text.noteOf} ${plainDate(noteDay)}`} value={(days[noteDay] && days[noteDay].note) || ''}
      onDone={v => { const old = (days[noteDay] && days[noteDay].note) || ''; if (v !== old && onDayChange) onDayChange(noteDay, { note: v }); setNoteDay(null); }} />}
  </Fragment>;
}

/* ---------- data ---------- */
export function DataTable({ columns, rows, selected = [], onSelect, sort, onSort, menu, label, defaultMenu, resetKey }) {
  const wrap = useRef(null);
  useLayoutEffect(() => { wrap.current.scrollTop = 0; }, [resetKey]);
  const [ctx, setCtx] = useState(defaultMenu || null), all = rows.length > 0 && rows.every(r => selected.includes(r.id));
  const toggle = id => onSelect && onSelect(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);
  return <div className="nc-tablewrap" ref={wrap}><table className="nc-table" aria-label={label}><thead><tr>{onSelect && <th style={{ width: 40 }}><Checkbox hideLabel label="Select all" checked={all} indeterminate={!all && selected.length > 0} onChange={() => onSelect(all ? [] : rows.map(r => r.id))} /></th>}
    {columns.map(c => { const on = sort && sort.key === c.key; return <th key={c.key} className="text-caption" data-align={c.align} style={{ width: c.width }} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
      {onSort && c.sortable !== false ? <button type="button" onClick={() => onSort({ key: c.key, dir: on && sort.dir === 'asc' ? 'desc' : 'asc' })}>{c.label}{on && <Icon name={sort.dir === 'asc' ? 'caret-up' : 'caret-down'} size={11} />}</button> : c.label}</th>; })}</tr></thead>
    <tbody>{rows.map(r => <tr key={r.id} aria-selected={onSelect ? selected.includes(r.id) : undefined} onClick={e => { if (!e.target.closest('button,a,label,input') && onSelect) e.ctrlKey || e.metaKey ? toggle(r.id) : onSelect([r.id]); }}
      onContextMenu={menu && (e => { e.preventDefault(); if (onSelect && !selected.includes(r.id)) onSelect([r.id]); const kb = !e.clientX && !e.clientY; setCtx({ row: r, ...(kb ? { rect: e.target.getBoundingClientRect() } : { x: e.clientX, y: e.clientY }) }); })}>
      {onSelect && <td><Checkbox hideLabel label={`Select ${r[columns[0].key]}`} checked={selected.includes(r.id)} onChange={() => toggle(r.id)} /></td>}
      {columns.map((c, i) => <td key={c.key} data-align={c.align} className={i === 0 ? 'text-strong' : 'text-body'}>{c.render ? c.render(r) : r[c.key]}</td>)}</tr>)}</tbody></table>
    {ctx && <Menu key={`${ctx.x},${ctx.y}`} items={menu(ctx.row || rows[0])} at={ctx} initialPath={ctx.path} label="Row actions" onClose={() => setCtx(null)} />}</div>;
}

export function Toast({ icon = 'check-circle', hue = 'mint', title, children, actions, onClose }) {
  return <div className="nc-toast nc-glass-raised" role="status" data-hue={hue}><IconTile name={icon} hue={hue} size={36} /><div className="nc-grow"><p className="text-strong">{title}</p>{children && <p className="nc-muted text-label">{children}</p>}{actions && <div className="nc-toast-actions">{actions}</div>}</div>
    {onClose && <IconButton size="sm" icon="x" label="Dismiss" onClick={onClose} />}</div>;
}
export const iconNames = Object.keys(ICONS);
