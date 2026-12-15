import { useSyncExternalStore } from 'react';
import { PLAN_KEY, readBook, type PlanBook } from '../../model/plan';

function read() {
  try {
    return { book: readBook(JSON.parse(window.localStorage.getItem(PLAN_KEY) ?? '{}')), temporary: false };
  } catch {
    return { book: readBook(null), temporary: true };
  }
}
let state = read();
const listeners = new Set<() => void>();
const get = () => state;
const notify = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

if (typeof window !== 'undefined') window.addEventListener('storage', event => {
  if (event.key === PLAN_KEY || event.key === null) {
    state = read();
    notify();
  }
});

export function changeBook(update: (book: PlanBook) => PlanBook) {
  const book = update(state.book);
  try {
    window.localStorage.setItem(PLAN_KEY, JSON.stringify(book));
    state = { book, temporary: false };
  } catch {
    state = { book, temporary: true };
  }
  notify();
}

export function usePlanBook() {
  return useSyncExternalStore(subscribe, get, get);
}
