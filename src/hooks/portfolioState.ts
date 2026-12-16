import type { PortfolioData } from "../types";
import { normalizeTextStyleIds } from "../text/textIds";

/** Compare content, not JSON indentation or object-key order. Array order remains meaningful. */
export function serializePortfolio(value: unknown): string {
  const normalize = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(normalize);
    if (entry && typeof entry === "object")
      return Object.fromEntries(
        Object.entries(entry)
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([key, child]) => [key, normalize(child)]),
      );
    return entry;
  };
  return JSON.stringify(normalize(value));
}

export interface PortfolioState {
  data: PortfolioData;
  savedData: PortfolioData;
  dataKey: string;
  savedKey: string;
  sourceKey: string;
  baselineVersion: number;
  conflict: boolean;
}
export type PortfolioAction =
  | { type: "draft"; data: PortfolioData }
  | { type: "source"; data: PortfolioData }
  | { type: "saved"; data: PortfolioData; startedAtVersion?: number };

export function createPortfolioState(data: PortfolioData): PortfolioState {
  data = normalizeTextStyleIds(data);
  const key = serializePortfolio(data);
  return {
    data,
    savedData: data,
    dataKey: key,
    savedKey: key,
    sourceKey: key,
    baselineVersion: 0,
    conflict: false,
  };
}

/**
 * Source refreshes and editor snapshots advance the saved baseline. A clean view
 * follows disk immediately; an unsaved draft stays intact until explicitly saved
 * or discarded. sourceKey prevents an older imported JSON module from reverting a
 * newly acknowledged save while Vite's corresponding HMR update is still pending.
 */
export function portfolioReducer(
  state: PortfolioState,
  action: PortfolioAction,
): PortfolioState {
  action = { ...action, data: normalizeTextStyleIds(action.data) };
  const key = serializePortfolio(action.data);
  if (action.type === "draft") {
    if (key === state.dataKey) return state;
    return {
      ...state,
      data: action.data,
      dataKey: key,
      conflict: state.conflict && key !== state.savedKey,
    };
  }
  if (action.type === "source" && key === state.sourceKey) return state;
  // A save or session read may finish after HMR or another completed request has
  // already observed newer content. Its captured snapshot must not roll that back.
  if (
    action.type === "saved" &&
    action.startedAtVersion !== undefined &&
    action.startedAtVersion !== state.baselineVersion &&
    key !== state.savedKey
  )
    return state;
  const sourceKey = action.type === "source" ? key : state.sourceKey;
  if (key === state.savedKey)
    return sourceKey === state.sourceKey
      ? state
      : { ...state, sourceKey, baselineVersion: state.baselineVersion + 1 };
  const dirty = state.dataKey !== state.savedKey;
  const matchesDraft = state.dataKey === key;
  if (!dirty || matchesDraft) {
    return {
      data: action.data,
      savedData: action.data,
      dataKey: key,
      savedKey: key,
      sourceKey,
      baselineVersion: state.baselineVersion + 1,
      conflict: false,
    };
  }
  return {
    ...state,
    savedData: action.data,
    savedKey: key,
    sourceKey,
    baselineVersion: state.baselineVersion + 1,
    conflict: true,
  };
}
