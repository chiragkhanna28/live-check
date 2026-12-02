export const THEME_KEY = "livecheck-theme";

/** Runs before the first paint, so a dark page never flashes light. Light is the default. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;
