import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const ROOT_CLASS = 'embedded-module-root';

/**
 * Element-level styles of an embedded module must stay inside its own tree.
 * Document-level selectors are moved onto the shadow root's wrapper so the
 * module keeps the same base font, colours and CSS variables as when it runs alone.
 */
export function scopeModuleCss(css: string): string {
  return css
    .replace(/:root\b/g, `.${ROOT_CLASS}`)
    .replace(/(^|\})\s*html(\s*\{)/g, `$1.${ROOT_CLASS}$2`)
    .replace(/(^|\})\s*body(\s*\{)/g, `$1.${ROOT_CLASS}$2`);
}

interface EmbeddedModuleProps {
  css: string;
  title: string;
  children: ReactNode;
}

/** Renders an existing module's React tree inside a shadow root with its own stylesheet. */
export function EmbeddedModule({ css, title, children }: EmbeddedModuleProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [mount, setMount] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    let style = shadow.querySelector<HTMLStyleElement>('style[data-embedded-module]');
    if (!style) {
      style = document.createElement('style');
      style.dataset.embeddedModule = '';
      shadow.append(style);
    }
    style.textContent = `:host{display:block}\n.${ROOT_CLASS}{all:initial;display:block}\n${css}`;
    let root = shadow.querySelector<HTMLDivElement>(`.${ROOT_CLASS}`);
    if (!root) {
      root = document.createElement('div');
      root.className = ROOT_CLASS;
      shadow.append(root);
    }
    const followFragment = (event: Event) => {
      const element = event.target instanceof Element ? event.target : null;
      const anchor = element?.closest<HTMLAnchorElement>('a[href^="#"]');
      const href = anchor?.getAttribute('href');
      if (!anchor || !href || href === '#') return;
      const destination = shadow.querySelector(`#${CSS.escape(href.slice(1))}`);
      if (!destination) return;
      event.preventDefault();
      destination.scrollIntoView();
    };
    shadow.addEventListener('click', followFragment);
    setMount(root);
    return () => shadow.removeEventListener('click', followFragment);
  }, [css]);

  return (
    <div ref={hostRef} className="min-h-full" aria-label={title} data-module={title}>
      {mount && createPortal(children, mount)}
    </div>
  );
}
