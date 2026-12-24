export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Reads and writes this browser's own storage, which may be switched off. */
export const store = {
  get<T>(key: string, or: T): T {
    try {
      return JSON.parse(localStorage.getItem(`openworld:${key}`) ?? 'null') ?? or;
    } catch {
      return or;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(`openworld:${key}`, JSON.stringify(value));
    } catch { /* Nothing's kept, and everything still works. */ }
  },
};

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: { [P in keyof HTMLElementTagNameMap[K]]?: HTMLElementTagNameMap[K][P] } = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}
export const button = (text: string, onclick: () => void, className = 'link') => el('button', { type: 'button', textContent: text, className, onclick });
