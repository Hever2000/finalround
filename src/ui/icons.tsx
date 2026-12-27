import type { ReactNode, SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

/** Trazos propios sobre una grilla de 24 px. Decorativos: el texto va en el botón. */
function icon(content: ReactNode, filled = false) {
  return function Icon(props: IconProps) {
    return (
      <svg
        viewBox="0 0 24 24"
        width="24"
        height="24"
        aria-hidden="true"
        focusable="false"
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...props}
      >
        {content}
      </svg>
    );
  };
}

const HEART = 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z';

export const HomeIcon = icon(<path d="M4 11 12 4l8 7v8.5h-5.5V14h-5v5.5H4Z" />);
export const MusicIcon = icon(
  <>
    <path d="M9 17.5V5.5l10-2v12" />
    <circle cx="6.5" cy="17.5" r="2.5" />
    <circle cx="16.5" cy="15.5" r="2.5" />
  </>,
);
/** Dorsal de competencia con sus alfileres. */
export const NumberIcon = icon(
  <>
    <rect x="3.5" y="5.5" width="17" height="13" rx="1.5" />
    <path d="M6.5 8.5h.01M17.5 8.5h.01M10.5 10.5l1.5-1v6M10.5 15.5h3" />
  </>,
);
export const TempoIcon = icon(<path d="M4 14v-4M8 17V7M12 20V4M16 17V7M20 14v-4" />);
export const SettingsIcon = icon(
  <>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </>,
);
export const DumbbellIcon = icon(<path d="M7 6.5v11M4 9v6M17 6.5v11M20 9v6M7 12h10" />);
export const InfoIcon = icon(
  <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 11.5V16M12 8.2h.01" />
  </>,
);
export const CalendarIcon = icon(<path d="M4.5 6h15v13.5h-15ZM4.5 10h15M8.5 3.5v4M15.5 3.5v4M8.5 15l2.3 2.2 4.7-4.7" />);
export const PlayIcon = icon(<path d="M7.5 4.6v14.8a.8.8 0 0 0 1.2.7l11.6-7.4a.8.8 0 0 0 0-1.4L8.7 3.9a.8.8 0 0 0-1.2.7Z" />, true);
export const PauseIcon = icon(<path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" />, true);
export const NextIcon = icon(<path d="M5 5.2v13.6a.7.7 0 0 0 1.1.6L15.5 13v6.5H18v-15h-2.5V11L6.1 4.6A.7.7 0 0 0 5 5.2Z" />, true);
export const PreviousIcon = icon(<path d="M19 5.2v13.6a.7.7 0 0 1-1.1.6L8.5 13v6.5H6v-15h2.5V11l9.4-6.4a.7.7 0 0 1 1.1.6Z" />, true);
export const ShuffleIcon = icon(<path d="M3.5 7H7l9 10h4M17.5 14.5 20 17l-2.5 2.5M3.5 17H7l2.5-2.8M13.5 9.8 16 7h4M17.5 4.5 20 7l-2.5 2.5" />);
export const RepeatIcon = icon(<path d="M4.5 11V9.5A2.5 2.5 0 0 1 7 7h12M16.5 4.5 19 7l-2.5 2.5M19.5 13v1.5A2.5 2.5 0 0 1 17 17H5M7.5 14.5 5 17l2.5 2.5" />);
export const RepeatOneIcon = icon(
  <path d="M4.5 11V9.5A2.5 2.5 0 0 1 7 7h12M16.5 4.5 19 7l-2.5 2.5M19.5 13v1.5A2.5 2.5 0 0 1 17 17H5M7.5 14.5 5 17l2.5 2.5M11.2 10.8l1.3-.8v4" />,
);
export const HeartIcon = icon(<path d={HEART} />);
export const HeartFilledIcon = icon(<path d={HEART} />, true);
export const MoreIcon = icon(<path d="M5 10.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4ZM12 10.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4ZM19 10.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4Z" />, true);
export const SearchIcon = icon(<path d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20" />);
export const CloseIcon = icon(<path d="m6 6 12 12M18 6 6 18" />);
export const HideIcon = icon(<path d="M4 4.5 20 19.5M9.8 6.3a9.6 9.6 0 0 1 2.2-.3c5.5 0 9 6 9 6a16 16 0 0 1-2.8 3.4M6.4 8.2A15.6 15.6 0 0 0 3 12s3.5 6 9 6a9 9 0 0 0 3.7-.8M10.2 10.3a2.5 2.5 0 0 0 3.5 3.5" />);
export const PlusIcon = icon(<path d="M12 5v14M5 12h14" />);
export const MinusIcon = icon(<path d="M5 12h14" />);
export const ImportIcon = icon(<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15" />);
export const BackIcon = icon(<path d="M14.5 5 7.5 12l7 7" />);
export const DownIcon = icon(<path d="m5 9 7 7 7-7" />);
export const ForwardIcon = icon(<path d="m9.5 5 7 7-7 7" />);
export const FolderIcon = icon(<path d="M3.5 18.5v-13H9l2 2.5h9.5v10.5Z" />);
export const PlaylistIcon = icon(<path d="M4 6.5h16M4 11.5h10M4 16.5h7M16 13.5v6l4.5-3Z" />);
export const QueueIcon = icon(<path d="M4 6h16M4 12h16M4 18h9" />);
export const GripIcon = icon(<path d="M5 9h14M5 15h14" />);
export const EditIcon = icon(<path d="m5 19 .8-3.6L16 5.2l2.8 2.8L8.6 18.2ZM13.5 7.7l2.8 2.8" />);
export const InboxIcon = icon(<path d="M4 13.5 6.5 5h11l2.5 8.5v5.5H4ZM4 13.5h4.5a3.5 3.5 0 0 0 7 0H20" />);
export const TrashIcon = icon(<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.5 10.5v5.5M13.5 10.5v5.5" />);
export const CheckIcon = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const AlertIcon = icon(<path d="M12 4.5 3.5 19h17ZM12 10v4M12 16.5h.01" />);
export const MicrophoneIcon = icon(<path d="M12 14.5a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3ZM5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />);
export const StopIcon = icon(<path d="M6 6h12v12H6z" />, true);
export const VolumeIcon = icon(<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />);
