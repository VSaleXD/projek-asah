const paths = {
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  box: <><path d="m3 7 9-4 9 4v10l-9 4-9-4V7Z"/><path d="m3 7 9 4 9-4M12 11v10M7.5 5l9 4"/></>,
  menu: <><rect x="5" y="3" width="15" height="18" rx="2"/><path d="M9 7h7M9 11h7M9 15h4M3 7h2M3 12h2M3 17h2"/></>,
  cashier: <><rect x="3" y="10" width="18" height="11" rx="2"/><rect x="6" y="3" width="12" height="7" rx="1"/><path d="M3 16h18M10 18h4"/></>,
  chart: <><path d="M3 3v18h18M7 16v-5m5 5V7m5 9v-7m4 7V4"/></>,
  check: <><rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-5"/></>,
  bag: <><path d="M4 8h16l1 13H3L4 8ZM8 9V7a4 4 0 0 1 8 0v2"/></>,
  forecast: <><path d="M3 3v18h18M6 15l5-5 3 3 7-7M16 6h5v5"/></>,
  history: <><path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>,
  arrow: <><path d="M5 12h14m-5-5 5 5-5 5"/></>,
  alert: <><path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/></>,
  empty: <><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m4 4h.01M7 14h.01"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  edit: <><path d="m15 5 4 4M4 20l4-1L20 7l-4-4L4 15l0 5Z"/></>,
  tick: <path d="m5 12 4 4L19 6"/>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
  eyeOff: <><path d="M3 3l18 18M10.6 5.1c.5-.1.9-.1 1.4-.1 6.5 0 10 7 10 7a19 19 0 0 1-3.1 4.1M6.2 6.2A20 20 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 4.8-1.2M10 10a2.8 2.8 0 0 0 4 4"/></>,
}
export default function UiIcon({ name, className = '', size = 20 }) {
  return <svg className={'ui-icon ' + className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>
}
