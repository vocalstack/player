import type { CSSProperties } from 'react';
import type { Site } from '../core/sites';

export function SiteIcon({ site, size = 16, tinted = false, style, className }: { site: Site; size?: number; tinted?: boolean; style?: CSSProperties; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" className={className} style={{ flex: 'none', display: 'block', color: tinted ? site.color : undefined, ...style }}>
      {site.glyph ? <path d={site.glyph} fill="currentColor" fillRule="evenodd" /> : <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
