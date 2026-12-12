/**
 * Beeld naast het inlogformulier (ADR 0019). Twee afzonderlijke composities die bij elkaar horen:
 * Licht is een netwerk op hoogtelijnen, Donker een meetscope met signaalbanen. Beide eindigen in een meetlijn.
 * Puur decoratief: geen tekst, geen getallen, geen verzonnen meetwaarden. CSS toont alleen de versie van het actieve thema.
 */
const WAVE = "M0 60 L40 60 L52 44 L64 70 L76 52 L96 56 L120 56 L132 30 L144 78 L156 48 L176 54 L210 54 L224 40 L236 64 L250 50 L290 52 L330 52 L342 22 L354 84 L366 46 L384 54 L430 54 L444 42 L456 62 L470 50 L520 52 L560 52";

function Wave({ y }: { y: number }) {
  return <g transform={`translate(40 ${y})`}>
    <path d="M0 96.5H560" className="scene-axis" />
    {Array.from({ length: 15 }, (_, i) => <path key={i} d={`M${i * 40 + 0.5} 96V${i % 5 === 0 ? 88 : 92}`} className="scene-axis" />)}
    <path d={WAVE} className="scene-wave" />
  </g>;
}

export default function LoginScene() {
  return <div className="login-scene" aria-hidden="true">
    <svg className="scene-light" viewBox="0 0 640 560" preserveAspectRatio="xMidYMax meet" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="scene-contour">
        <path d="M120 250C120 170 200 110 310 110C430 110 520 170 520 250C520 330 430 380 320 380C200 380 120 330 120 250Z" />
        <path d="M160 250C160 190 226 146 312 146C406 146 480 192 480 252C480 312 406 348 320 348C226 348 160 310 160 250Z" />
        <path d="M204 252C204 210 252 180 314 180C380 180 434 212 434 254C434 296 382 318 320 318C254 318 204 292 204 252Z" />
        <path d="M250 254C250 230 280 212 316 212C356 212 388 230 388 256C388 280 356 292 320 292C282 292 250 278 250 254Z" />
        <path d="M60 250C60 140 170 60 310 60C460 60 584 140 584 252C584 362 464 430 320 430C170 430 60 360 60 250Z" />
      </g>
      <g className="scene-links">
        <path d="M320 252L188 170M320 252L470 162M320 252L456 352M320 252L176 344M188 170L104 110M470 162L560 96M456 352L548 412M176 344L92 420M188 170L176 344" />
      </g>
      <g className="scene-node"><rect x="166" y="148" width="44" height="44" rx="3" /><rect x="448" y="140" width="44" height="44" rx="3" /><rect x="434" y="330" width="44" height="44" rx="3" /><rect x="154" y="322" width="44" height="44" rx="3" /></g>
      <g className="scene-leaf"><circle cx="104" cy="110" r="7" /><circle cx="560" cy="96" r="7" /><circle cx="548" cy="412" r="7" /><circle cx="92" cy="420" r="7" /></g>
      <rect x="292" y="224" width="56" height="56" rx="4" className="scene-core" />
      <path d="M306 238L320 252L334 238M320 252V266" className="scene-core-mark" />
      <Wave y={420} />
    </svg>
    <svg className="scene-dark" viewBox="0 0 640 560" preserveAspectRatio="xMidYMax meet" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g className="scene-ring"><circle cx="320" cy="244" r="200" /><circle cx="320" cy="244" r="150" /><circle cx="320" cy="244" r="100" /><circle cx="320" cy="244" r="50" /></g>
      <path d="M320 34V454M110 244H530" className="scene-cross" />
      <g className="scene-trace">
        <path d="M24 92H120L168 140H232L272 180" /><path d="M24 140H96L128 172V196L168 236H260" /><path d="M616 76H520L472 124V164L420 216H372" />
        <path d="M616 300H536L496 340H404L364 300" /><path d="M140 452V392L188 344H268L292 320" /><path d="M520 452V404L472 356V316" />
      </g>
      <g className="scene-pin"><circle cx="272" cy="180" r="5" /><circle cx="260" cy="236" r="5" /><circle cx="372" cy="216" r="5" /><circle cx="364" cy="300" r="5" /><circle cx="292" cy="320" r="5" /><circle cx="472" cy="316" r="5" /></g>
      <path d="M320 244L452 112" className="scene-sweep" />
      <rect x="292" y="216" width="56" height="56" rx="4" className="scene-core" />
      <path d="M306 230L320 244L334 230M320 244V258" className="scene-core-mark" />
      <Wave y={420} />
    </svg>
  </div>;
}
