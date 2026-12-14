import { createContext } from "react";

// True in compact mode. Most of compact mode is CSS (see styles.css); this is for the few places
// that change what's shown, like how much of an email is previewed.
export const CompactContext = createContext(false);
