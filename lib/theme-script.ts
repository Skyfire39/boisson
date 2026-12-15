// Script d'apparence exécuté dans <head> avant React (importable côté serveur).
// Il pose data-theme="light" | "dark" sur <html> avant le premier affichage :
// pas de flash blanc au chargement, même hors ligne.

export const CLE_THEME = "boissons:theme";
const FOND = { light: "#f2f2f7", dark: "#000000" };

/** Exécuté tel quel dans le navigateur avant React (donc en ES5, sans dépendance). */
export const SCRIPT_THEME = `(function(){
var m=window.matchMedia("(prefers-color-scheme: dark)");
function a(){
  var p="auto";try{p=localStorage.getItem("${CLE_THEME}")||"auto"}catch(e){}
  var d=p==="sombre"||(p==="auto"&&m.matches);
  var r=document.documentElement;
  r.setAttribute("data-theme",d?"dark":"light");
  r.style.colorScheme=d?"dark":"light";
  var c=d?"${FOND.dark}":"${FOND.light}";
  var t=document.querySelectorAll('meta[name="theme-color"]');
  for(var i=0;i<t.length;i++)t[i].setAttribute("content",c);
}
window.__appliquerTheme=a;a();
if(m.addEventListener)m.addEventListener("change",a);else if(m.addListener)m.addListener(a);
})()`;
