export const MODE_KEY = "theme";
export const SKIN_KEY = "skin";
export const DEFAULT_SKIN = "aero";
export const themeInitScript = `(function(){var d=document.documentElement;try{var s=localStorage.getItem("skin"),t=localStorage.getItem("theme");d.setAttribute("data-skin",s==="console"?"console":"aero");d.classList.toggle("dark",t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches));}catch(e){d.setAttribute("data-skin","aero");}})();`;
