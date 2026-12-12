import {useState} from 'react';
import {Radio} from 'lucide-react';
import {getShowCoverUrl} from '../lib/artwork';

interface ShowCoverProps {
  slug: string;
  title: string;
  image?: string;
  className?: string;
  sizes?: string;
}

export function ShowCover({
  slug,
  title,
  image = '',
  className = '',
}: ShowCoverProps) {
  const [failed, setFailed] = useState(false);
  const src = getShowCoverUrl({slug, image});

  if (failed) {
    return (
      <div
        role="img"
        aria-label={`${title} broadcast cover artwork`}
        className={`flex flex-col items-center justify-center bg-surface-muted border border-border-subtle text-ink p-4 select-none ${className}`}
      >
        <Radio className="w-8 h-8 text-accent-text mb-2" aria-hidden="true" />
        <span className="font-serif text-sm font-medium text-center leading-snug">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${title} risograph broadcast cover artwork`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-surface-muted ${className}`}
    />
  );
}
