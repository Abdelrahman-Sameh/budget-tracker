// Light, dark, or the same as the device. Runs before anything is drawn, so the page never flashes the wrong colours.
{
const dark=matchMedia('(prefers-color-scheme: dark)'),read=()=>{try{return localStorage.getItem('bt-theme')||'auto'}catch{return'auto'}};
let mode=read();
const paint=()=>{const d=mode==='dark'||mode==='auto'&&dark.matches;document.documentElement.dataset.theme=d?'dark':'light';document.querySelector('meta[name=theme-color]').content=d?'#1a1b1c':'#f3f3f2'};
window.theme={get mode(){return mode},get dark(){return document.documentElement.dataset.theme==='dark'},set(m){mode=m;try{localStorage.setItem('bt-theme',m)}catch{}paint()}};
dark.addEventListener('change',paint);paint();
}
