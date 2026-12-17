import React from 'react';

/** At small sizes the gold silhouette keeps the path legible. */
export const QuestLogo: React.FC<{ size?: number; className?: string }> = ({ size = 32, className }) => (
  <img width={size} height={size} className={className} alt="" draggable={false}
    src={size <= 32 ? './gold.svg' : './icon.svg'} />
);

/** Same viewBox as public/icon.svg. Follow the centre of its gold road up to the castle. */
export function QuestLogMark() {
  return (
    <span className="qc-log-mark" aria-hidden="true">
      <QuestLogo size={36} />
      <svg viewBox="-5 -82 684 684" fill="none">
        <path className="qc-road-light" pathLength="100" strokeLinecap="round" strokeWidth="52"
          d="M654 444 C558 502 461 517 345 463 S129 388 241 361 S340 323 273 314 S312 288 317 256" />
        <path className="qc-castle-star" d="M298 16 Q304 80 356 86 Q304 92 298 156 Q292 92 240 86 Q292 80 298 16Z" />
      </svg>
    </span>
  );
}
