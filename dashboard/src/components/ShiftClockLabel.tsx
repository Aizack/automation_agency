import React, { useEffect, useState } from 'react';

export interface ShiftClockLabelProps {
  shiftStatus?: string;
  shiftStartTs: number | null;
  idleLabel?: string;
  className?: string;
}

const formatElapsed = (ms: number): string => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};

/**
 * Reloj aislado de jornada laboral: el intervalo de 1 segundo vive aquí dentro
 * para evitar re-renderizar todo OpticaCockpit o ClientDashboard cada segundo.
 */
export const ShiftClockLabel: React.FC<ShiftClockLabelProps> = ({
  shiftStatus,
  shiftStartTs,
  idleLabel = '00:00:00',
  className = '',
}) => {
  const [display, setDisplay] = useState<string>(() =>
    (shiftStatus === 'working' || shiftStatus === 'lunch') && shiftStartTs
      ? formatElapsed(Date.now() - shiftStartTs)
      : idleLabel
  );

  useEffect(() => {
    const syncNow = () => {
      if ((shiftStatus === 'working' || shiftStatus === 'lunch') && shiftStartTs) {
        return formatElapsed(Date.now() - shiftStartTs);
      }
      return idleLabel;
    };
    setDisplay(syncNow());
    if ((shiftStatus !== 'working' && shiftStatus !== 'lunch') || !shiftStartTs) {
      return;
    }
    const intervalId = window.setInterval(() => {
      setDisplay(formatElapsed(Date.now() - shiftStartTs));
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [shiftStatus, shiftStartTs, idleLabel]);

  return <span className={className}>{display}</span>;
};
