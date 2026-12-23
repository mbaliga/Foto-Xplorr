import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon, type IconName } from "./icons";

export function IconButton(p: { icon: IconName; label: string; onClick?: () => void; on?: boolean; fill?: boolean; disabled?: boolean; class?: string; weight?: number; testid?: string }) {
  return (
    <button type="button" class={`ib ${p.on ? "on" : ""} ${p.class ?? ""}`} aria-label={p.label} title={p.label} aria-pressed={p.on} disabled={p.disabled} onClick={p.onClick} data-testid={p.testid}>
      <Icon name={p.icon} fill={p.fill} weight={p.weight} />
    </button>
  );
}

/** A word you can press. The only button shape in the rooms. */
export function Word(p: { children: ComponentChildren; onClick?: () => void; strong?: boolean; danger?: boolean; disabled?: boolean; testid?: string; aside?: ComponentChildren; type?: "submit" | "button" }) {
  return (
    <button type={p.type ?? "button"} class={`word ${p.strong ? "strong" : ""} ${p.danger ? "danger" : ""}`} onClick={p.onClick} disabled={p.disabled} data-testid={p.testid}>
      {p.children}{p.aside !== undefined && <span class="aside">{p.aside}</span>}
    </button>
  );
}

/** One of a few, as words in a line. */
export function Pick<T extends string | number>(p: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; hide?: boolean }) {
  return (
    <div class="field" role="radiogroup" aria-label={p.label}>
      {!p.hide && <span class="field-name">{p.label}</span>}
      <div class="picks">
        {p.options.map(([v, name]) => <button type="button" role="radio" aria-checked={v === p.value} class={`pick ${v === p.value ? "on" : ""}`} onClick={() => p.onChange(v)} key={v}>{name}</button>)}
      </div>
    </div>
  );
}

export function Switch(p: { label: string; on: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label class="field switch">
      <span class="field-name">{p.label}{p.hint && <Hint text={p.hint} />}</span>
      <input type="checkbox" role="switch" checked={p.on} onChange={(e) => p.onChange(e.currentTarget.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}

export function Slider(p: { label: string; value: number; min: number; max: number; step?: number; show?: string; onInput: (v: number) => void; onReset?: () => void; testid?: string }) {
  const part = (p.value - p.min) / (p.max - p.min), zero = p.min < 0 ? -p.min / (p.max - p.min) : 0;
  return (
    <label class="slider" onDblClick={p.onReset}>
      <span class="slider-head"><span>{p.label}</span><output>{p.show ?? p.value}</output></span>
      <input type="range" min={p.min} max={p.max} step={p.step ?? 1} value={p.value} aria-label={p.label} data-testid={p.testid} onInput={(e) => p.onInput(+e.currentTarget.value)}
        style={{ "--a": `${Math.min(part, zero) * 100}%`, "--b": `${Math.max(part, zero) * 100}%` }} />
    </label>
  );
}

/** Longer explanations live behind this mark, never on the surface. */
export function Hint(p: { text: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);
  return (
    <span class="hint" ref={ref}>
      <button type="button" aria-label="What this means" aria-expanded={open} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open); }}><Icon name="info" size={17} weight={1.7} /></button>
      {open && <span class="hint-text" role="note">{p.text}</span>}
    </span>
  );
}

export function TextField(p: { label: string; value: string; onInput: (v: string) => void; placeholder?: string; type?: "text" | "password" | "number" | "search"; autoComplete?: string; testid?: string; end?: ComponentChildren; autoFocus?: boolean }) {
  return (
    <label class="field text">
      <span class="field-name">{p.label}</span>
      <span class="text-box"><input type={(p.type ?? "text") as "text"} value={p.value} placeholder={p.placeholder} onInput={(e) => p.onInput(e.currentTarget.value)} autocomplete={(p.autoComplete ?? "off") as "off"} spellcheck={false} data-testid={p.testid} ref={(el) => { if (p.autoFocus && el && !el.dataset.seen) { el.dataset.seen = "1"; el.focus({ preventScroll: true }); } }} />{p.end}</span>
    </label>
  );
}
