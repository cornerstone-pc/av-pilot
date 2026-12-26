const lastFaderStep = 1023;

export function nearestFaderStep(level: number): number {
  return Math.round(level * lastFaderStep);
}

function positionFromDb(db: number): number {
  if (db < -60) {
    return (db + 90) / 480;
  }
  if (db < -30) {
    return (db + 70) / 160;
  }
  if (db < -10) {
    return (db + 50) / 80;
  }
  return (db + 30) / 40;
}

export function faderLevelFromDb(db: number): number {
  const position = Math.min(1, Math.max(0, positionFromDb(db)));
  return nearestFaderStep(position) / lastFaderStep;
}
