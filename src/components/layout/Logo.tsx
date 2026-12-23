import { useId } from 'react';

/** Luffy Chess emblem: a regal Chess Queen whose head is Luffy wearing his signature yellow Straw Hat & red ribbon. */
export function LogoIcon({ size = 28, className, ...rest }: { size?: number; className?: string; 'aria-hidden'?: boolean }) {
  const id = useId().replace(/:/g, '');
  const gIvory = `lq-ivory-${id}`;
  const gGold = `lq-gold-${id}`;
  const gSkin = `lq-skin-${id}`;
  const gStrawTop = `lq-st-${id}`;
  const gStrawBrim = `lq-sb-${id}`;
  const gStrawUnder = `lq-su-${id}`;
  const gRibbon = `lq-rb-${id}`;
  const gHair = `lq-hr-${id}`;
  const cBody = `lq-bc-${id}`;

  return (
    <svg viewBox="48 24 416 482" width={(size * 416) / 482} height={size} className={className} fill="none" strokeLinejoin="round" strokeLinecap="round" {...rest}>
      <defs>
        <linearGradient id={gIvory} x1="0.16" y1="0" x2="0.84" y2="1">
          <stop offset="0" stopColor="#fffef9" />
          <stop offset="0.52" stopColor="#f6e9cc" />
          <stop offset="1" stopColor="#cfb27c" />
        </linearGradient>
        <linearGradient id={gGold} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#fff3a8" />
          <stop offset="0.45" stopColor="#f8c537" />
          <stop offset="1" stopColor="#c47708" />
        </linearGradient>
        <linearGradient id={gSkin} x1="0.3" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#ffe5c7" />
          <stop offset="0.65" stopColor="#f7c698" />
          <stop offset="1" stopColor="#e3a472" />
        </linearGradient>
        <linearGradient id={gStrawTop} x1="0.2" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#ffeb85" />
          <stop offset="0.48" stopColor="#f4c232" />
          <stop offset="1" stopColor="#c98710" />
        </linearGradient>
        <linearGradient id={gStrawBrim} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#ffe26d" />
          <stop offset="0.55" stopColor="#eab326" />
          <stop offset="1" stopColor="#b57209" />
        </linearGradient>
        <linearGradient id={gStrawUnder} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#9e6208" />
          <stop offset="1" stopColor="#5c3503" />
        </linearGradient>
        <linearGradient id={gRibbon} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#ff4949" />
          <stop offset="0.48" stopColor="#dc1b24" />
          <stop offset="1" stopColor="#960b14" />
        </linearGradient>
        <linearGradient id={gHair} x1="0.3" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#2c3140" />
          <stop offset="0.45" stopColor="#161820" />
          <stop offset="1" stopColor="#0b0c11" />
        </linearGradient>
        <clipPath id={cBody}>
          <path d="M192 316 C192 356 168 392 132 414 C118 423 112 433 112 444 v5 h-4 c-11 0-19 8-19 18 v5 c0 10 8 18 19 18 h296 c11 0 19-8 19-18 v-5 c0-10-8-18-19-18 h-4 v-5 c0-11-6-21-20-30 c-36-22-60-58-60-98 Z" />
        </clipPath>
      </defs>

      {/* Chess Queen body */}
      <path
        d="M192 316 C192 356 168 392 132 414 C118 423 112 433 112 444 v5 h-4 c-11 0-19 8-19 18 v5 c0 10 8 18 19 18 h296 c11 0 19-8 19-18 v-5 c0-10-8-18-19-18 h-4 v-5 c0-11-6-21-20-30 c-36-22-60-58-60-98 Z"
        fill={`url(#${gIvory})`}
      />
      <g clipPath={`url(#${cBody})`}>
        <path d="M288 310 C296 364 328 402 416 432 v66 H296 C308 442 284 378 274 310 Z" fill="#bfa068" opacity="0.58" />
        <path d="M206 326 C202 362 182 392 150 416 C174 402 194 378 216 332 Z" fill="#ffffff" opacity="0.92" />
        <path d="M180 356 Q256 366 332 356 L336 370 Q256 380 176 370 Z" fill={`url(#${gGold})`} opacity="0.92" />
        <rect x="86" y="448" width="340" height="14" fill={`url(#${gGold})`} />
        <rect x="86" y="470" width="340" height="24" fill="#9c7e4c" opacity="0.28" />
      </g>
      <path
        d="M192 316 C192 356 168 392 132 414 C118 423 112 433 112 444 v5 h-4 c-11 0-19 8-19 18 v5 c0 10 8 18 19 18 h296 c11 0 19-8 19-18 v-5 c0-10-8-18-19-18 h-4 v-5 c0-11-6-21-20-30 c-36-22-60-58-60-98 Z"
        stroke="#14110f"
        strokeWidth="11"
      />
      <path d="M114 449 H398" stroke="#14110f" strokeWidth="8" />
      <path d="M132 426 Q256 436 380 426" stroke="#14110f" strokeWidth="6.5" opacity="0.72" />
      <path d="M188 358 Q256 368 324 358" stroke="#14110f" strokeWidth="6" opacity="0.75" />

      {/* Queen coronet collar with pearl tips */}
      <path d="M170 318 L128 248 L184 282 L206 238 L256 274 L306 238 L328 282 L384 248 L342 318 Z" fill={`url(#${gGold})`} stroke="#14110f" strokeWidth="10" />
      <circle cx="126" cy="244" r="14" fill={`url(#${gGold})`} stroke="#14110f" strokeWidth="8" />
      <circle cx="386" cy="244" r="14" fill={`url(#${gGold})`} stroke="#14110f" strokeWidth="8" />
      <circle cx="122" cy="240" r="4.5" fill="#fffbe6" />
      <circle cx="382" cy="240" r="4.5" fill="#fffbe6" />
      <rect x="166" y="300" width="180" height="28" rx="14" fill={`url(#${gGold})`} stroke="#14110f" strokeWidth="10" />
      <circle cx="256" cy="314" r="11.5" fill={`url(#${gRibbon})`} stroke="#14110f" strokeWidth="6" />
      <circle cx="253" cy="311" r="3.2" fill="#ffa3a3" />

      {/* Straw hat back underside */}
      <g transform="rotate(-4.5 256 156)">
        <ellipse cx="256" cy="164" rx="192" ry="50" fill={`url(#${gStrawUnder})`} stroke="#14110f" strokeWidth="11" />
      </g>

      {/* Luffy's head & face */}
      <path d="M228 270 v32 h56 v-32 Z" fill="#e6ac7b" stroke="#14110f" strokeWidth="9" />
      <path d="M174 202 C154 200 153 233 175 239" fill={`url(#${gSkin})`} stroke="#14110f" strokeWidth="9" />
      <path d="M338 202 C358 200 359 233 337 239" fill={`url(#${gSkin})`} stroke="#14110f" strokeWidth="9" />
      <path
        d="M172 164 L138 194 L162 200 L144 226 L176 236 L176 174 Z M340 164 L374 194 L350 200 L368 226 L336 236 L336 174 Z"
        fill={`url(#${gHair})`}
        stroke="#14110f"
        strokeWidth="8"
      />
      <path d="M174 172 C172 226 184 264 218 282 C234 290 278 290 294 282 C328 264 340 226 338 172 Z" fill={`url(#${gSkin})`} stroke="#14110f" strokeWidth="10" />
      <path d="M178 174 Q256 192 334 174 L334 194 Q256 210 178 194 Z" fill="#c98a5b" opacity="0.42" />

      {/* Eyes, eyebrows, nose, scar, grin */}
      <ellipse cx="220" cy="214" rx="14.5" ry="15.5" fill="#ffffff" stroke="#14110f" strokeWidth="5.8" />
      <circle cx="222" cy="214" r="5.6" fill="#121216" />
      <circle cx="219" cy="210" r="2.4" fill="#ffffff" />
      <ellipse cx="292" cy="214" rx="14.5" ry="15.5" fill="#ffffff" stroke="#14110f" strokeWidth="5.8" />
      <circle cx="290" cy="214" r="5.6" fill="#121216" />
      <circle cx="287" cy="210" r="2.4" fill="#ffffff" />
      <path d="M203 194 Q220 187 237 195" stroke="#14110f" strokeWidth="6" />
      <path d="M275 195 Q292 187 309 194" stroke="#14110f" strokeWidth="6" />
      <path d="M256 222 L252 232 L260 233" stroke="#14110f" strokeWidth="4.6" />
      <path d="M281 237 Q296 242 311 234" stroke="#63221c" strokeWidth="4.2" />
      <path d="M291 235 L289 243 M302 234 L301 242" stroke="#63221c" strokeWidth="3.2" />
      <ellipse cx="198" cy="237" rx="9" ry="4.5" fill="#e87a6a" opacity="0.26" />
      <ellipse cx="314" cy="237" rx="9" ry="4.5" fill="#e87a6a" opacity="0.26" />
      <path d="M212 243 Q256 254 300 243 C298 271 279 282 256 282 C233 282 214 271 212 243 Z" fill="#ffffff" stroke="#14110f" strokeWidth="6.5" />
      <path d="M219 262 Q256 270 293 262" stroke="#14110f" strokeWidth="3.6" opacity="0.72" />

      {/* Spiky black hair bangs */}
      <path
        d="M168 164 L160 202 L180 183 L188 205 L204 180 L224 200 L239 174 L256 200 L273 174 L292 199 L308 179 L322 203 L332 183 L352 202 L344 164 Q256 146 168 164 Z"
        fill={`url(#${gHair})`}
        stroke="#14110f"
        strokeWidth="7.5"
      />
      <path d="M204 171 L214 183 M255 168 L256 184 M304 171 L295 183" stroke="#4c5570" strokeWidth="4" opacity="0.72" />

      {/* Yellow Straw Hat + Crimson Red Ribbon */}
      <g transform="rotate(-4.5 256 138)">
        <path
          d="M64 154 C88 124 162 112 256 112 C350 112 424 124 448 154 C416 173 345 181 256 181 C167 181 96 173 64 154 Z"
          fill={`url(#${gStrawBrim})`}
          stroke="#14110f"
          strokeWidth="11"
        />
        <path d="M94 152 C140 165 200 170 256 170 C312 170 372 165 418 152" stroke="#fff4b0" strokeWidth="4.5" opacity="0.6" />
        <path
          d="M146 144 C148 70 192 38 256 38 C320 38 364 70 366 144 Q256 162 146 144 Z"
          fill={`url(#${gStrawTop})`}
          stroke="#14110f"
          strokeWidth="11"
        />
        <path d="M174 102 C185 65 216 51 246 50" stroke="#fff9c7" strokeWidth="10" opacity="0.78" />
        <path d="M172 84 Q256 70 340 84 M158 106 Q256 92 354 106" stroke="#b5740a" strokeWidth="3" opacity="0.28" />
        <path d="M286 44 C334 54 360 86 362 140 Q328 150 308 150 C320 104 312 65 286 44 Z" fill="#a86407" opacity="0.26" />
        <path d="M146 118 Q256 138 366 118 L366 147 Q256 166 146 147 Z" fill={`url(#${gRibbon})`} stroke="#14110f" strokeWidth="9.5" />
        <path d="M168 131 Q212 140 250 140" stroke="#ff9494" strokeWidth="5.5" opacity="0.68" />
      </g>
    </svg>
  );
}
