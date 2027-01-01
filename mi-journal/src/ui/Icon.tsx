const PATHS = {
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5',
  close: 'M6 6l12 12M18 6L6 18',
  download: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  shield: 'M12 3.5l7 2.5v5.5c0 4.3-2.8 7.4-7 9-4.2-1.6-7-4.7-7-9V6zM9 12l2.2 2.2L15.2 10',
  trash: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5',
  upload: 'M12 15V4M7 8.5l5-5 5 5M5 20h14',
  image: 'M4 6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM4.5 16l4.5-4.5 4 4 2.5-2.5 4 4M15 9.2v.1',
  palette: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.6 0 2-1 1.6-2.1-.6-1.6.3-2.9 1.9-2.9h1.8c2 0 3.2-1.4 3.2-3.5C20.5 7 16.7 3.5 12 3.5zM7.8 12.2v.1M9.5 8.2v.1M14.3 7.8v.1',
  grid: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  trophy: 'M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0zM7.5 5.5H4.5V7a3 3 0 0 0 3 3M16.5 5.5h3V7a3 3 0 0 1-3 3M12 14v3.5M8.5 20h7M9.5 17.5h5',
  flag: 'M6 20.5V4M6 4.5h11l-2.5 4 2.5 4H6',
  trading: 'M4 16.5l5-5 3.5 3.5L20 7.5M15 7.5h5v5',
  deporte: 'M4 9.5v5M7 7v10M17 7v10M20 9.5v5M7 12h10',
  fe: 'M12 3.5v17M7 9h10',
  trabajo: 'M4 8.5h16v10.5H4zM9 8.5V5.5h6v3M4 13h16',
  familia: 'M12 19.5S4.5 15 4.5 9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7.5 1.6C19.5 15 12 19.5 12 19.5z',
  personal: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} pathLength={name === 'check' ? 1 : undefined} />
    </svg>
  )
}
