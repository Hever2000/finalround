import { useState } from 'react';

const LOGO = '/icons/dancers-192.png';

/** Decorativa: el nombre va al lado o en el botón. Sin foto, o si no se puede abrir, muestra el logo. */
export function ProfileAvatar({ url, className = '' }: { url: string | null; className?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <img
      src={url && url !== broken ? url : LOGO}
      alt=""
      draggable={false}
      onError={() => setBroken(url)}
      className={`artwork rounded-full ${className}`}
    />
  );
}
