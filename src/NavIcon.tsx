const paths = {
  "albums": "M3 5h7v7H3z M14 5h7v7h-7z M3 15h7v5H3z M14 15h7v5h-7z",
  "tracks": "M9 17V6l11-2v11 M9 8l11-2 M9 17a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0 M20 15a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0",
  "queue": "M4 6h16 M4 12h12 M4 18h8 M17 15l4 3-4 3z",
  "heart": "M12 20S2 14 2 8a5 5 0 0 1 10-1A5 5 0 0 1 22 8c0 6-10 12-10 12z",
  "list": "M4 6h16 M4 12h16 M4 18h10",
  "add": "M4 6h15 M4 12h9 M4 18h7 M18 13v9 M14 17.5h8",
  "refresh": "M20 9a8 8 0 1 0 0 7 M20 3v6h-6",
  "settings": "M10 3h4l.7 2.5 2 .9 2.3-.9 2 3.4-1.8 1.8v2.6l1.8 1.8-2 3.4-2.3-.9-2 .9L14 21h-4l-.7-2.5-2-.9-2.3.9-2-3.4 1.8-1.8v-2.6L3 8.9l2-3.4 2.3.9 2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0"
} as const;
export function NavIcon({name}:{name:keyof typeof paths}){return <svg className="nav-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>}
