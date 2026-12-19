// Original campus print. Shared geometry keeps the SVG small at all resolutions.
const fs = require("fs");
let seed = 391;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rep = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
const use = (id, x, y, scale = 1) =>
  `<use href="#${id}" transform="translate(${x} ${y}) scale(${scale})"/>`;
const rect = (x, y, w, h, c) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const path = (d, c) => `<path d="${d}" fill="${c}"/>`;
const ink = "#103d40",
  shade = "#34716b",
  light = "#fff2cd",
  sand = "#e8b176",
  ochre = "#b56546";
const people = (
  x,
  y,
  k,
  c,
  hair = 0,
) => `<g transform="translate(${x} ${y}) scale(${k})">
<path d="M-5-39L-4-20 -8 0H-4L1-18 3-27 7-2H11L10-22 9-40" fill="#142f39"/>
<path d="M-11 0h8v-3h-5M7-2h9l-5-3H7" fill="#f8dfab"/>
<circle cy="-62" r="5.4" fill="#66382e"/><path d="M-5-59Q-10-70 1-69Q9-68 5-60L3-64 -3-60Z" fill="#132f36"/>
${hair ? '<circle cy="-67" cx="-3" r="6" fill="#132f36"/>' : ""}
<path d="M-9-51L-14-32 M8-50L14-36" stroke="#763f2e" stroke-width="3"/>
<path d="M-12-45L-10-54 -4-57H4L10-53 13-44 9-43 10-34 -8-34 -7-44Z" fill="${c}"/>
<rect x="-9" y="-54" width="13" height="19" rx="5" fill="#173f43"/><path d="M-7-42H2" stroke="#afad7b"/></g>`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 720">
<defs>
<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#84c6c5"/><stop offset=".65" stop-color="#ffedc0"/></linearGradient>
<g id="pane">${rect(0, 0, 18, 38, ink)}${rect(2, 2, 13, 32, shade)}<path stroke="#edc992" d="M9 0V38M0 13H18M0 25H18"/>${rect(-2, 38, 22, 3, light)}</g>
<g id="bay">${rect(0, 0, 46, 153, sand)}${rect(0, 0, 46, 13, ochre)}${use("pane", 15, 21)}${rect(0, 70, 46, 6, light)}${path("M6 153V109a17 17 0 1 1 34 0V153", ink)}${path("M4 153V109a19 19 0 1 1 38 0V153h-4V109a15 15 0 1 0-30 0V153", light)}</g>
<g id="col">${rect(-1, 0, 20, 122, "#bc734b")}${rect(0, 0, 15, 122, light)}${rect(9, 0, 6, 122, "#ecc084")}${rect(-5, 0, 27, 6, light)}${rect(-3, 7, 22, 5, sand)}${rect(-4, 115, 24, 7, light)}</g>
<g id="pine"><path d="M0 0Q-23-2 -14-57L-1-154Q8-137 15-52T0 0" fill="${ink}"/><path d="M-1-154Q8-137 15-52T0 0" fill="${shade}"/></g>
<g id="flowers">${rep(16, (i) => `<circle cx="${Math.round(rand() * 68 - 34)}" cy="${Math.round(rand() * 28 - 14)}" r="${Math.round(7 + rand() * 14)}"/>`)}</g>
<g id="jac"><path d="M0 0Q17-100-14-163L-80-232 -50-211 -6-165 -19-250 0-204 3-144 66-194 107-248 77-186 17-129 21-95 69-136 117-148 64-117 25-77 29 0" fill="#303842"/>
${rep(28, (i) => {
  let x = Math.round(rand() * 270 - 125),
    y = Math.round(-238 + x * 0.25 + rand() * 70);
  return `<g fill="${["#343b58", "#5a527b", "#876e9b", "#a98bb4"][Math.floor(i / 7)]}">${use("flowers", x, y - Math.floor(i / 7) * 14)}</g>`;
})}</g>
</defs>
${rect(0, 0, 800, 720, "url(#sky)")}
<circle cx="541" cy="217" r="134" fill="#ffe19a"/>
<path d="M-30 189H291L221 174 165 176Q106 126 60 162Z M475 246H810V186L720 206 664 200 589 233Z M188 125H373L283 111 247 118Z" fill="#fff5d8" opacity=".8"/>
<path d="M0 290L108 194 155 201 196 226 246 201 401 203 522 291 586 271 667 225 701 226 800 187V472H0" fill="#75a7a0"/>
<path d="M0 345L113 215 79 293 169 240 208 269 251 211 234 260 296 219 309 249 368 222 404 237 456 292 548 329 678 243 621 326 800 231V475H0" fill="#518686"/>
<path d="M0 366L168 299 231 332 297 288 414 355 518 335 556 352 705 275 810 301V520H0" fill="#326966"/>
<path fill="none" stroke="${ink}" stroke-width="2.6" d="M168 123q12-3 20 7 3-12 16-14M218 86q9-2 16 6 3-10 14-11M237 143q7-2 11 4 3-8 10-9"/>
${rep(17, (i) => use("pine", 9 + i * 51, 443, (0.55 + rand() * 0.6).toFixed(2)))}
<path d="M-10 386L65 338H729L820 386" fill="#a7543d"/>${rect(0, 380, 800, 10, light)}
${rep(18, (i) => use("bay", i * 46 - 8, 390))}
<g transform="translate(396 0)">
${rect(-80, 268, 160, 142, ochre)}${rect(-75, 263, 150, 130, sand)}${rect(-62, 215, 124, 115, light)}
${rect(-65, 225, 130, 11, ochre)}${rect(-55, 236, 110, 85, sand)}
<path d="M-69 216Q-64 163-17 147L-10 138H10L17 147Q63 163 69 216" fill="${ink}"/>
<path d="M-30 216Q-28 161-8 146L9 146Q48 159 63 216" fill="#297469"/>
<path d="M0 144Q30 169 29 216L51 216Q41 164 0 144" fill="#68a18c"/>
<path stroke="#eed098" fill="none" d="M0 144V216M0 145Q-43 166-50 216M0 145Q45 168 50 216"/>
${rect(-12, 126, 24, 18, ink)}${rect(-7, 127, 14, 13, light)}${path("M-17 126L0 104 17 126", ink)}${rect(-1, 62, 2, 47, ink)}
<g transform="translate(1 63)"><path fill="#d34e37" d="M0 0H47V14H0Z"/><path fill="#254b72" d="M0 14H47V28H0Z"/><path d="M0 0L22 14H47M0 28L22 14" fill="none" stroke="white" stroke-width="10"/><path d="M0 0L22 14H47M0 28L22 14" fill="none" stroke="#007c59" stroke-width="6"/><path d="M0 4L15 14 0 24" fill="#142c31" stroke="#efbf5b" stroke-width="2"/></g>
${rect(-74, 215, 148, 10, light)}
<circle cy="273" r="30" fill="${ink}"/><circle cy="273" r="25" fill="#fff4d1"/>
${rep(12, (i) => `<path d="M0 251v4" stroke="${ink}" stroke-width="2" transform="rotate(${i * 30} 0 273)"/>`)}
<path d="M-11 267L0 273 8 257" fill="none" stroke="${ink}" stroke-width="3"/>
${[-53, 35].map((x) => use("pane", x, 314)).join("")}
${rect(-146, 381, 292, 158, ochre)}${rect(-123, 391, 246, 142, "#7d4538")}
${rep(5, (i) => `<path fill="${ink}" d="M${-112 + i * 48} 532v-64a16 16 0 1 1 32 0v64"/>`)}
${rep(6, (i) => use("col", -128 + i * 48, 399, 1.06))}
${path("M-161 390L0 308 161 390Z", light)}${path("M-135 384L0 318 135 384Z", ochre)}${path("M-109 379L4 329 113 379Z", sand)}
<circle cy="357" r="13" fill="${ochre}"/><circle cy="357" r="9" fill="${light}"/>
${rect(-155, 389, 310, 10, light)}
${rep(7, (i) => rect(-148 - i * 7, 528 + i * 6, 296 + i * 14, 6, i % 2 ? ochre : light))}
</g>
${rect(0, 570, 800, 150, "#94ad73")}
<path d="M240 570H546L775 720H-45" fill="#f8d599"/>
<path d="M278 571H467L294 720H12M0 631L230 603 0 676M800 676L483 594 653 671 525 693 800 710" fill="#dba56a"/>
${use("jac", 37, 585, 1.26)}${use("jac", 756, 599, "-1.38 1.38")}
${rep(18, (i) => `<g fill="${i % 2 ? ink : shade}">${use("flowers", i < 9 ? i * 20 : 594 + i * 12, Math.round(572 + rand() * 42), 1.25)}</g>`)}
${use("pine", 179, 561, 1.15)}${use("pine", 616, 566, 1.16)}
<path d="M0 720V625L122 668 198 682 147 688 230 720M800 720V592L700 655 638 661 681 672 597 720" fill="#173f40"/>
${people(353, 577, 0.56, "#f5b448")}${people(374, 580, 0.61, "#faf0d5", 1)}${people(500, 606, 0.81, "#984837")}${people(524, 607, 0.84, light)}
<path d="M237 665L95 707 129 699 320 665Z" fill="#b98453"/>
${people(256, 665, 1.63, "#f9b23e", 1)}${people(308, 662, 1.8, "#fff4d8")}
</svg>`;
fs.writeFileSync("public/vendor/quad.svg", svg);
