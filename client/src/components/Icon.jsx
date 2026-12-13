const PATHS = {
  dashboard: 'M4 13h6V4H4v9Zm10 7h6V11h-6v9ZM4 20h6v-4H4v4Zm10-13h6V4h-6v3Z',
  analytics: 'M4 19V5m0 14h16M8 16V9m4 7v-4m4 4V7',
  students: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  staff: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20a6 6 0 0 1 12 0m1-5a5 5 0 0 1 5 5',
  academics: 'M3 8l9-4 9 4-9 4-9-4Zm0 0v6m18-6v6M7 11v5c0 1.7 2.2 3 5 3s5-1.3 5-3v-5',
  exams: 'M8 4h8a2 2 0 0 1 2 2v14l-6-3-6 3V6a2 2 0 0 1 2-2Zm1 5h6M9 13h6',
  finance: 'M3 8h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Zm0 0 3-4h12l3 4M16 13h2',
  library: 'M5 4h4v16H5V4Zm6 0h4v16h-4V4Zm6.5.5 3.5 15-3 .8-3.6-15 3.1-.8Z',
  transport: 'M4 16V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9M4 16h16M4 16v2m16-2v2M7 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm10 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM4 11h16',
  inventory: 'M4 8l8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4M12 12v8',
  communication: 'M4 5h16v11H9l-5 4V5Z',
  admin: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6l7-3Z',
  users: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8a8 8 0 0 1 16 0',
  roles: 'M15 7a4 4 0 1 0-6.9 2.6M12 20a8 8 0 0 0 8-8M4 20h8m4-4 2 2 3-3',
  schools: 'M12 3 3 8h18L12 3Zm-6 5v9m6-9v9m6-9v9M3 21h18',
  theme: 'M12 3a9 9 0 1 0 0 18h1.5a2.5 2.5 0 0 0 0-5H13a2 2 0 0 1 0-4h3a4 4 0 0 0 0-8h-4Zm-4 5h.01M7 13h.01M10 16h.01',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8-3 1.5-1-1-2.6-1.8.4-1.3-1.3.4-1.8L15 4.5l-1 1.5h-2l-1-1.5-2.6 1 .4 1.8L7.5 8.6 5.7 8.2l-1 2.6L6.2 12l-1.5 1 1 2.6 1.8-.4 1.3 1.3-.4 1.8 2.6 1 1-1.5h2l1 1.5 2.6-1-.4-1.8 1.3-1.3 1.8.4 1-2.6L20 12Z',
  backup: 'M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  audit: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm2 5h6M9 12h6M9 16h4',
  bell: 'M15 17H9m9 0h1l-1.5-2.5V10a5.5 5.5 0 0 0-11 0v4.5L5 17h13ZM10 20a2 2 0 0 0 4 0',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5.5-1.5L21 21',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14',
  print: 'M7 8V4h10v4M7 18H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v6H7v-6Z',
  edit: 'M4 20h4L20 8l-4-4L4 16v4Zm10-14 4 4',
  trash: 'M5 7h14M10 7V4h4v3m-7 0 1 13h8l1-13',
  logout: 'M15 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-3m2-8 4 4-4 4m4-4H9',
  chevronLeft: 'M14 6l-6 6 6 6',
  chevronRight: 'M10 6l6 6-6 6',
  check: 'M5 13l4 4L19 7',
  alert: 'M12 4l9 16H3l9-16Zm0 5v5m0 3h.01',
  mail: 'M3 6h18v12H3V6Zm0 0 9 7 9-7',
  calendar: 'M7 3v3m10-3v3M4 8h16M5 6h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z',
  clipboard: 'M9 4h6v3H9V4Zm-3 3h12v13H6V7Zm3 5h6m-6 4h4',
  shield: 'M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6l7-3Zm-2 9 2 2 3-3',
  database: 'M12 7c4 0 7-1 7-2s-3-2-7-2-7 1-7 2 3 2 7 2Zm-7-2v6c0 1 3 2 7 2s7-1 7-2V5m-14 6v6c0 1 3 2 7 2s7-1 7-2v-6',
  chart: 'M4 20V10m5 10V4m5 16v-7m5 7V8',
  home: 'M4 11l8-7 8 7v9H4v-9Zm5 9v-6h6v6',
  key: 'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-3 3v9m0-4 3-3m-3 3-3-3',
  refresh: 'M4 12a8 8 0 0 1 13.7-5.7L20 8m0-4v4h-4M20 12a8 8 0 0 1-13.7 5.7L4 16m0 4v-4h4',
  filter: 'M4 5h16l-6 7v6l-4 2v-8L4 5Z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0 0c3-3 4.5-6 4.5-9S15 3 12 3 7.5 6 7.5 9s1.5 6 4.5 9ZM3 12h18',
  moon: 'M20 14a8 8 0 1 1-9.5-9.5A7 7 0 0 0 20 14Z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0-14v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4',
  message: 'M4 5h16v10H9l-5 4V5Z',
  book: 'M5 4h6v16H5V4Zm8 0h6v16h-6V4Z',
  wallet: 'M3 8h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Zm0 0 2-4h11l2 4m-3 5h3',
};

export default function Icon({ name, size = 18, className = '', strokeWidth = 1.7 }) {
  const path = PATHS[name] || PATHS.dashboard;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} />
    </svg>
  );
}
