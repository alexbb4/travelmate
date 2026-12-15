export type MarkupTool = 'pen' | 'highlighter' | 'arrow' | 'circle' | 'text' | 'pin';

export type MarkupTextSize = 'sm' | 'md' | 'lg';

export interface NormalizedPoint {
  x: number; // 0..1 relative to canvas width
  y: number; // 0..1 relative to canvas height
}

export interface MarkupStroke {
  id: string;
  kind: 'pen' | 'highlighter' | 'arrow' | 'circle';
  color: string;
  width: number;
  points: NormalizedPoint[];
}

export interface MarkupPin {
  id: string;
  text: string;
  x: number; // 0..1
  y: number; // 0..1
  color: string;
}

export interface MarkupTextItem {
  id: string;
  text: string;
  x: number; // 0..1
  y: number; // 0..1
  color: string;
  size: MarkupTextSize;
}

export interface MarkupDocument {
  strokes: MarkupStroke[];
  pins: MarkupPin[];
  texts?: MarkupTextItem[];
}

export const EMPTY_MARKUP_DOC: MarkupDocument = {
  strokes: [],
  pins: [],
  texts: [],
};

export function parseMarkupDocument(raw: string | null | undefined): MarkupDocument {
  if (!raw) return EMPTY_MARKUP_DOC;
  try {
    const parsed = JSON.parse(raw) as Partial<MarkupDocument>;
    return {
      strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
      pins: Array.isArray(parsed.pins) ? parsed.pins : [],
      texts: Array.isArray(parsed.texts) ? parsed.texts : [],
    };
  } catch {
    return EMPTY_MARKUP_DOC;
  }
}

export function serializeMarkupDocument(doc: MarkupDocument): string {
  return JSON.stringify(doc);
}
