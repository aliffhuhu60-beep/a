const P = {
  pause: 'M8 5v14M16 5v14', play: 'M7 5l12 7-12 7z', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11', mute: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', check: 'M5 12.500l4.500 4.500L19 7.500', trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.500 11v5M13.500 11v5',
  shuffle: 'M4 7h3c5 0 5 10 10 10h3M4 17h3c1.700 0 2.800-1.100 3.700-2.600M14 8.700C14.800 7.700 15.700 7 17 7h3M18 4.500L20.500 7 18 9.500M18 14.500l2.500 2.500-2.500 2.500',
  copy: 'M9 9h10v11H9zM5 15V4h10', download: 'M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', home: 'M4 11l8-7 8 7M6.500 9.500V20h11V9.500', again: 'M19 12a7 7 0 1 1-2.200-5.100M19 4v4h-4',
} as const;
export type IconName = keyof typeof P;
export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[name]} /></svg>
);
