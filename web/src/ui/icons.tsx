/** Line icons on a 24 by 24 grid. The first group is the one the Ubuntu Touch, Linux, Windows and Mac apps draw (ut/app/qml/Icon.qml). */
const SHAPES = {
  back: "M15 5L8 12L15 19", next: "M9 5L16 12L9 19", close: "M6 6L18 18M18 6L6 18", menu: "M4 8H20M4 16H14", search: "M10.5 5A5.5 5.5 0 1 1 10.49 5M14.6 14.6L20 20",
  heart: "M12 20C5 15 3.5 11.5 3.5 8.8C3.5 6.2 5.5 4.5 7.8 4.5C9.6 4.5 11.1 5.5 12 7.1C12.9 5.5 14.4 4.5 16.2 4.5C18.5 4.5 20.5 6.2 20.5 8.8C20.5 11.5 19 15 12 20Z",
  trash: "M5 7H19M9.5 7V4.5H14.5V7M7 7L8 20H16L17 7M10.5 10.5L10.7 16.5M13.5 10.5L13.3 16.5", restore: "M8 5L4.5 8.5L8 12M4.5 8.5H14A5 5 0 0 1 14 18.5H9",
  share: "M12 15V4M8 8L12 4L16 8M6 12V19.5H18V12", info: "M12 3.5A8.5 8.5 0 1 1 11.99 3.5M12 11V16.5M12 7.6V7.9", play: "M8 5L19 12L8 19Z", pause: "M8.5 5.5V18.5M15.5 5.5V18.5",
  check: "M6 12.5L10.5 17L18.5 7.5", plus: "M12 5V19M5 12H19", minus: "M5 12H19", copy: "M9 9H19V19H9ZM5 15V5H15",
  settings: "M4 8H12.5M17.5 8H20M15 5.5A2.5 2.5 0 1 1 14.99 5.5M4 16H6.5M11.5 16H20M9 13.5A2.5 2.5 0 1 1 8.99 13.5",
  up: "M5 15L12 8L19 15", down: "M12 4V15M8 11L12 15L16 11M6 19.5H18", edit: "M4.5 19.5L5.5 15L16 4.5L19.5 8L9 18.5ZM13.5 7L17 10.5",
  crop: "M7 3.5V17H20.5M3.5 7H17V20.5", turn: "M18.5 9A7 7 0 1 0 19 13.5M19 4.5V9H14.5", flip: "M12 4V20M8.5 7L3.5 17H8.5ZM15.5 7L20.5 17H15.5Z", light: "M12 8A4 4 0 1 1 11.99 8M12 3V4.5M12 19.5V21M3 12H4.5M19.5 12H21M5.6 5.6L6.7 6.7M17.3 17.3L18.4 18.4M5.6 18.4L6.7 17.3M17.3 6.7L18.4 5.6",
  look: "M9 5A5 5 0 1 1 8.99 5M15 5A5 5 0 1 1 14.99 5M12 10A5 5 0 1 1 11.99 10", pen: "M4 18C7 10 9 9 10 12S12 17 14 12S18 6 20 6", text: "M5 7V5H19V7M12 5V19M9.5 19H14.5", arrow: "M5 19L19 5M10 5H19V14", box: "M5 6H19V18H5Z", ring: "M12 5A7 7 0 1 1 11.99 5",
  undo: "M8 5L4.5 8.5L8 12M4.5 8.5H14A5 5 0 0 1 14 18.5H9", redo: "M16 5L19.5 8.5L16 12M19.5 8.5H10A5 5 0 0 0 10 18.5H15", live: "M12 9.5A2.5 2.5 0 1 1 11.99 9.5M12 6A6 6 0 1 1 11.99 6M12 2.5V2.6M21.5 12V12.1M12 21.5V21.6M2.5 12V12.1M18.7 5.3V5.4M18.7 18.7V18.8M5.3 18.7V18.8M5.3 5.3V5.4",
  sound: "M4 10V14H7.5L12 18V6L7.5 10ZM15 9.5A4 4 0 0 1 15 14.5M17.5 7A7.5 7.5 0 0 1 17.5 17", quiet: "M4 10V14H7.5L12 18V6L7.5 10ZM15.5 10L19.5 14M19.5 10L15.5 14", show: "M3 12C6 7 9 5.5 12 5.5S18 7 21 12C18 17 15 18.5 12 18.5S6 17 3 12ZM12 9.5A2.5 2.5 0 1 1 11.99 9.5",
  slides: "M4 6H16V16H4ZM8 19H20V9M9 8.5L13 11L9 13.5Z", whole: "M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15", grid: "M5 5H10V10H5ZM14 5H19V10H14ZM5 14H10V19H5ZM14 14H19V19H14Z",
} as const;
export type IconName = keyof typeof SHAPES;

export function Icon(p: { name: IconName; size?: number; fill?: boolean; weight?: number }) {
  return (
    <svg width={p.size ?? 24} height={p.size ?? 24} viewBox="0 0 24 24" fill={p.fill ? "currentColor" : "none"} stroke="currentColor" stroke-width={p.weight ?? 1.6} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={SHAPES[p.name]} />
    </svg>
  );
}
