const STORAGE_KEY = 'orbital_ricochet_save_v1';

export interface SaveData {
  highScore: number;
  bestWave: number;
  muted: boolean;
}

const DEFAULT_SAVE: SaveData = {
  highScore: 0,
  bestWave: 0,
  muted: false,
};

export function loadSaveData(): SaveData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      highScore:
        typeof parsed.highScore === 'number' && Number.isFinite(parsed.highScore)
          ? Math.max(0, Math.floor(parsed.highScore))
          : 0,
      bestWave:
        typeof parsed.bestWave === 'number' && Number.isFinite(parsed.bestWave)
          ? Math.max(0, Math.floor(parsed.bestWave))
          : 0,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function saveSaveData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota or storage restriction failures cleanly.
  }
}
