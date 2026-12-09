import { initials, colorForString } from '../../lib/utils';

export function Avatar({ name, src, color, size = 'md', ring = false, className = '' }) {
  const sizes = {
    xs: 'h-8 w-8 text-xs',
    sm: 'h-10 w-10 text-sm',
    md: 'h-14 w-14 text-lg',
    lg: 'h-20 w-20 text-2xl',
    xl: 'h-28 w-28 text-3xl',
    '2xl': 'h-40 w-40 text-5xl',
  };
  const sizeClass = sizes[size] || sizes.md;
  const bg = color || colorForString(name || '');

  if (src) {
    return (
      <div className={`relative shrink-0 ${className}`}>
        <img
          src={src}
          alt={name || 'avatar'}
          className={`${sizeClass} rounded-full object-cover ${
            ring ? 'ring-2 ring-brand-500/60 ring-offset-2 ring-offset-ink-950' : ''
          }`}
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full font-bold text-white ${className}`}
      style={{ background: `linear-gradient(135deg, ${bg}, ${bg}cc)` }}
    >
      {initials(name || '?')}
    </div>
  );
}
