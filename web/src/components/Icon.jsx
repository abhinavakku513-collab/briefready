// Path data on a 24 x 24 grid. Drawn as outlines, except the names in FILLED.
export const ICONS = {
  check: 'M4 13l5 5L20 6',
  question: 'M7.5 8a4.5 4.5 0 1 1 6.2 4.2c-1.1.5-1.7 1.3-1.7 2.5v.8M12 20.5h.01',
  dash: 'M5 12h14',
  warning: 'M12 3 2 21h20L12 3ZM12 10v5M12 18h.01',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM12 11v6M12 7h.01',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  pencil: 'M4 20l1-5L16 4l4 4L9 19l-5 1Z',
  quote: 'M10 6C6 7 4 10 4 14v4h6v-6H7c0-2 1-3.5 3-4V6ZM20 6c-4 1-6 4-6 8v4h6v-6h-3c0-2 1-3.5 3-4V6Z',
  close: 'M6 6l12 12M18 6L6 18',
  dot: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
  up: 'M12 20V4M5 11l7-7 7 7',
};
const FILLED = new Set(['quote', 'dot']);

/**
 * A small inline SVG in the text's colour and size. Always decorative: the meaning must be in a word next to it or,
 * on an icon-only button, in the button's aria-label.
 * @param {{name: keyof typeof ICONS, className?: string}} props
 */
export default function Icon({ name, className = '' }) {
  const filled = FILLED.has(name);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`inline shrink-0 align-[-0.125em] ${className}`.trimEnd()}
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
