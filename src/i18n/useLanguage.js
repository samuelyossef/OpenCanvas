import { useEffect, useState } from "react";
import { getLanguage, subscribeLanguage } from "./index.js";

/** Current interface language; re-renders the component when it changes. */
export function useLanguage() {
  const [lang, setLang] = useState(getLanguage);
  useEffect(() => subscribeLanguage(setLang), []);
  return lang;
}
