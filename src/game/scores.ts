export type ScoreRow = {
  name: string;
  score: number;
  wave: number;
};

export type SaveData = {
  version: 1;
  scores: ScoreRow[];
  mute: boolean;
  shake: boolean;
  callsign: string;
};

const KEY = "cinder-wake-v1";

export function emptySave(shake = true): SaveData {
  return { version: 1, scores: [], mute: false, shake, callsign: "ACE" };
}

export function sanitizeName(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 12);
  return clean.length > 0 ? clean : "ACE";
}

function validRow(row: unknown): row is ScoreRow {
  if (!row || typeof row !== "object") return false;
  const item = row as ScoreRow;
  return (
    typeof item.name === "string" &&
    typeof item.score === "number" &&
    Number.isFinite(item.score) &&
    typeof item.wave === "number"
  );
}

export function loadSave(): SaveData {
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptySave(!reduce);
    const data = JSON.parse(raw) as Partial<SaveData>;
    if (!data || data.version !== 1 || !Array.isArray(data.scores)) return emptySave(!reduce);
    return {
      version: 1,
      mute: Boolean(data.mute),
      shake: data.shake !== false,
      callsign: sanitizeName(typeof data.callsign === "string" ? data.callsign : "ACE"),
      scores: data.scores.filter(validRow).slice(0, 8),
    };
  } catch {
    return emptySave(!reduce);
  }
}

export function writeSave(save: SaveData) {
  localStorage.setItem(KEY, JSON.stringify(save));
}

export function insertScore(save: SaveData, row: ScoreRow): SaveData {
  const scores = [...save.scores, row]
    .sort((a, b) => b.score - a.score || b.wave - a.wave)
    .slice(0, 8);
  return { ...save, scores, callsign: row.name };
}

export function qualifies(save: SaveData, score: number) {
  if (score <= 0) return false;
  if (save.scores.length < 8) return true;
  return score >= save.scores[save.scores.length - 1].score;
}
