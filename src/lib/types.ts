export interface PgnHeaders {
  event: string;
  site: string;
  date: string;
  round: string;
  white: string;
  black: string;
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
}

export interface TranscribedPly {
  plyIndex: number;
  moveNumber: number;
  side: "w" | "b";
  raw: string;
  alternatives: string[];
  confidence: number; // 0.0 to 1.0
  illegible: boolean;
  pageIndex: number;
}

export interface TranscribedScoresheet {
  headers: Partial<PgnHeaders>;
  plies: TranscribedPly[];
  warnings?: string[];
}

export type PlyStatus = "clean" | "auto_fixed" | "ambiguous" | "locked";

export interface CandidateMoveOption {
  san: string;
  from: string;
  to: string;
  promotion?: string;
  moveCost: number;
  pathTotalCost: number;
  survivesToEnd: boolean;
  reason: string;
}

export interface SolvedPly {
  plyIndex: number;
  moveNumber: number;
  side: "w" | "b";
  san: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  raw: string;
  alternatives: string[];
  confidence: number;
  illegible: boolean;
  pageIndex: number;
  moveCost: number;
  reason: string;
  status: PlyStatus;
  candidates: CandidateMoveOption[];
}

export interface SolvedGame {
  plies: SolvedPly[];
  totalCost: number;
  finalFen: string;
  issueCount: number;
  ambiguousCount: number;
  autoFixedCount: number;
  stoppedEarlyAtPly?: number;
}
