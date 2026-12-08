export const MODE_KEY = "theme";
export const SKIN_KEY = "skin";
export const DEFAULT_SKIN = "aero";

/**
 * Inline in <head>: zet skin en de klasse `dark` vóór de eerste paint en volgt bij 'Auto'
 * wijzigingen van het systeemthema. Dit is de enige bron die bij het laden het thema zet.
 * Wijzig je deze tekst, werk dan THEME_SCRIPT_HASH in src/lib/csp.ts bij;
 * tests/theme.test.ts controleert dat.
 */
export const themeInitScript = `(function(){var d=document.documentElement,m=matchMedia("(prefers-color-scheme: dark)");function a(){var s=null,t=null;try{s=localStorage.getItem("skin");t=localStorage.getItem("theme");}catch(e){}d.setAttribute("data-skin",s==="console"?"console":"aero");d.classList.toggle("dark",t==="dark"||(t!=="light"&&m.matches));}a();m.addEventListener("change",a);})();`;
