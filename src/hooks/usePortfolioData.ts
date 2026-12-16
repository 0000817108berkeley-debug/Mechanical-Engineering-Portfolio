import { useCallback, useEffect, useReducer } from "react";
import type { PortfolioData } from "../types";
import { createPortfolioState, portfolioReducer } from "./portfolioState";

/** The browser owns the draft; repository files or authenticated hosted storage persist it. */
export function usePortfolioData(source: PortfolioData) {
  const [state, dispatch] = useReducer(
    portfolioReducer,
    source,
    createPortfolioState,
  );
  useEffect(() => {
    dispatch({ type: "source", data: source });
  }, [source]);
  const setData = useCallback(
    (data: PortfolioData) => dispatch({ type: "draft", data }),
    [],
  );
  const acceptSaved = useCallback(
    (data: PortfolioData) =>
      dispatch({
        type: "saved",
        data,
        startedAtVersion: state.baselineVersion,
      }),
    [state.baselineVersion],
  );
  const dirty = state.dataKey !== state.savedKey;

  // This hook stays mounted when the editor closes or enters the public preview.
  useEffect(() => {
    if (
      !(import.meta.env.DEV || import.meta.env.VITE_HOSTED_EDITOR === "true") ||
      !dirty
    )
      return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    data: state.data,
    savedData: state.savedData,
    setData,
    acceptSaved,
    dirty,
    conflict: state.conflict,
  };
}
