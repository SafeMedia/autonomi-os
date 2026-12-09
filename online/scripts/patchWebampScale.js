const { readFileSync, writeFileSync } = require("fs");
const { join } = require("path");

const ROOT = join(__dirname, "..");
const BUNDLE_PATH = "public/Program Files/Webamp/webamp.bundle.min.js";
const SCALE = "(window.__webampScale||1)";

const PATCHES = [
  {
    name: "drag",
    replacement: `const A=(e=>{const t=${SCALE};return 1===t?e:{x:Math.round(e.x/t),y:Math.round(e.y/t)}})({x:Se(a)-o.x,y:Ie(a)-o.y})`,
    search: "const A={x:Se(a)-o.x,y:Ie(a)-o.y}",
  },
  {
    name: "resize",
    replacement: `const a=(Se(t)-u.x)/${SCALE},o=(Ie(t)-u.y)/${SCALE}`,
    search: "const a=Se(t)-u.x,o=Ie(t)-u.y",
  },
  {
    name: "marquee",
    replacement: `const t=(Se(e)-n)/${SCALE};r(-t)`,
    search: "const t=Se(e)-n;r(-t)",
  },
  {
    name: "trackMove",
    replacement: `Math.floor((s-h)/${SCALE}/13)`,
    search: "Math.floor((s-h)/13)",
  },
  {
    name: "drop",
    replacement: `const r=(e.clientY-n.y)/${SCALE},`,
    search: "const r=e.clientY-n.y,",
  },
  {
    name: "size",
    replacement: `A((e=>{const t=${SCALE};return{width:Math.floor(e.width/t),height:Math.floor(e.height/t)}})(ve())),u.style.right="auto"`,
    search: 'A(ve()),u.style.right="auto"',
  },
  {
    name: "onScreen",
    replacement: `{height:a,width:o}=(e=>{const t=${SCALE};return{height:Math.floor(e.height/t),width:Math.floor(e.width/t)}})(ve())`,
    search: "{height:a,width:o}=ve()",
  },
  {
    name: "center",
    replacement: `{top:o,left:A,width:s,height:l}=(e=>{const t=${SCALE};return{top:e.top/t,left:e.left/t,width:e.width/t,height:e.height/t}})(e),u=A+window.scrollX/${SCALE},c=o+window.scrollY/${SCALE}`,
    search:
      "{top:o,left:A,width:s,height:l}=e,u=A+window.scrollX,c=o+window.scrollY",
  },
  {
    name: "menu",
    replacement: `const n=(e=>{const t=${SCALE};return 1===t?e:Object.assign(e,{transform:"scale("+t+")",transformOrigin:"0 0"})})({top:e.top,left:e.left,position:"absolute"});return Object(s.createPortal)(Object(a.jsx)("div",{style:n,ref:r=>{const S=${SCALE};if(1===S||!r)return;let c=0;const f=()=>{const u=r.firstElementChild;if(!r.isConnected||!u){c++<10&&window.requestAnimationFrame(f);return}const h=u.offsetTop+u.offsetHeight,w=u.offsetLeft+u.offsetWidth,k=Math.min(S,window.innerHeight/h,window.innerWidth/w);r.style.transform="scale("+k+")";r.style.top=Math.max(0,Math.min(e.top,window.innerHeight-h*k))+"px";r.style.left=Math.max(0,Math.min(e.left,window.innerWidth-w*k))+"px";r.onmouseover=v=>{const p=v.target instanceof Element&&v.target.closest("li.parent"),l=p&&p.firstElementChild;l&&window.requestAnimationFrame(()=>{l.style.top="";l.style.left="";l.style.right="";const b=l.getBoundingClientRect();if(b.right>window.innerWidth){l.style.left="auto";l.style.right="100%"}const d=Math.min(b.bottom-window.innerHeight,b.top);d>0&&(l.style.top=l.offsetTop-d/k+"px")})}};f()},children:e.children}),t)`,
    search:
      'const n={top:e.top,left:e.left,position:"absolute"};return Object(s.createPortal)(Object(a.jsx)("div",{style:n,children:e.children}),t)',
  },
  {
    name: "marqueeMouseUp",
    replacement:
      'document.addEventListener("touchmove",i),document.addEventListener("mouseup",o)',
    search:
      'document.addEventListener("touchmove",i),document.addEventListener("touseup",o)',
  },
];

const count = (text, part) => text.split(part).length - 1;

const patchState = (source, { replacement, search }) => {
  const searches = count(source, search);
  const replacements = count(source, replacement);

  if (searches === 1 && replacements === 0) return "apply";
  if (searches === 0 && replacements === 1) return "applied";

  return `its text occurs ${searches} times and its replacement ${replacements} times`;
};

const applyScalePatches = (source) =>
  PATCHES.reduce((patched, patch) => {
    const state = patchState(patched, patch);

    if (state === "applied") return patched;
    if (state !== "apply") {
      throw new Error(`[webamp-scale] cannot patch "${patch.name}": ${state}`);
    }

    return patched.replace(patch.search, () => patch.replacement);
  }, source);

const readBundle = () => readFileSync(join(ROOT, BUNDLE_PATH), "latin1");

const isCurrent = (source = readBundle()) =>
  PATCHES.every((patch) => patchState(source, patch) === "applied");

module.exports = {
  BUNDLE_PATH,
  PATCHES,
  applyScalePatches,
  isCurrent,
  patchState,
  readBundle,
};

if (require.main === module) {
  const args = process.argv.slice(2);

  try {
    if (args[0] === "--check") {
      const current = isCurrent();

      console.info(
        current
          ? "[webamp-scale] the bundle is patched"
          : "[webamp-scale] the bundle is not patched"
      );
      process.exitCode = current ? 0 : 1;
    } else if (args.length === 0) {
      const source = readBundle();
      const patched = applyScalePatches(source);

      if (patched === source) {
        console.info("[webamp-scale] the bundle was patched already");
      } else {
        writeFileSync(join(ROOT, BUNDLE_PATH), patched, "latin1");
        console.info(`[webamp-scale] patched ${BUNDLE_PATH}`);
      }
    } else {
      console.error("Usage: node scripts/patchWebampScale.js [--check]");
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
