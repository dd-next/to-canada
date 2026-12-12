import type { ReactNode } from 'react';

export function SourceLink({ sourceId, children }: { sourceId: string; children: ReactNode }) {
  const id = `source-${sourceId}`;
  return (
    <a href={`#${id}`} onClick={event => {
      // Keep native fragment navigation, including modified clicks that open a separate tab.
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const source = document.getElementById(id);
      if (source instanceof HTMLDetailsElement) source.open = true;
    }}>{children}</a>
  );
}
