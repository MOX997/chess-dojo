import { useId } from 'react';

/** Luffy Chess emblem: a classic ivory Chess Pawn crowned with Luffy's intense grin and iconic Straw Hat. */
export function LogoIcon({ size = 28, className, ...rest }: { size?: number; className?: string; 'aria-hidden'?: boolean }) {
  const id = useId().replace(/:/g, '');
  const gIvory = `lp-ivory-${id}`;
  const gCollar = `lp-collar-${id}`;
  const gSkin = `lp-skin-${id}`;
  const gStrawDome = `lp-sd-${id}`;
  const gStrawBrim = `lp-sb-${id}`;
  const gStrawUnder = `lp-su-${id}`;
  const gRibbon = `lp-rb-${id}`;
  const gHair = `lp-hr-${id}`;
  const cBody = `lp-bc-${id}`;

  return (
    <svg viewBox="36 12 440 492" width={(size * 440) / 492} height={size} className={className} fill="none" strokeLinejoin="round" strokeLinecap="round" {...rest}>
      <defs>
        <linearGradient id={gIvory} x1="0.16" y1="0" x2="0.84" y2="1">
          <stop offset="0" stopColor="#fffdf6" />
          <stop offset="0.52" stopColor="#f2e3c2" />
          <stop offset="1" stopColor="#c9ab74" />
        </linearGradient>
        <linearGradient id={gCollar} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#fff8e0" />
          <stop offset="0.5" stopColor="#ead3a3" />
          <stop offset="1" stopColor="#ba975c" />
        </linearGradient>
        <linearGradient id={gSkin} x1="0.28" y1="0.05" x2="0.72" y2="0.95">
          <stop offset="0" stopColor="#f8cca0" />
          <stop offset="0.55" stopColor="#e5aa7d" />
          <stop offset="1" stopColor="#c8865c" />
        </linearGradient>
        <linearGradient id={gStrawDome} x1="0.2" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#f6cf6e" />
          <stop offset="0.52" stopColor="#e3ae48" />
          <stop offset="1" stopColor="#be8229" />
        </linearGradient>
        <linearGradient id={gStrawBrim} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor="#f3c766" />
          <stop offset="0.55" stopColor="#dda442" />
          <stop offset="1" stopColor="#b47824" />
        </linearGradient>
        <linearGradient id={gStrawUnder} x1="0.5" y1="0" x2="0.5" y2="1">
          <stop offset="0" stopColor="#ba823b" />
          <stop offset="0.65" stopColor="#946128" />
          <stop offset="1" stopColor="#6b4118" />
        </linearGradient>
        <linearGradient id={gRibbon} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#df3643" />
          <stop offset="0.5" stopColor="#c32230" />
          <stop offset="1" stopColor="#8b121e" />
        </linearGradient>
        <linearGradient id={gHair} x1="0.3" y1="0" x2="0.7" y2="1">
          <stop offset="0" stopColor="#222733" />
          <stop offset="0.45" stopColor="#141720" />
          <stop offset="1" stopColor="#0b0d12" />
        </linearGradient>
        <clipPath id={cBody}>
          <path d="M196 312 C194 354 168 392 128 414 C114 422 108 432 108 444 v5 h-4 c-11 0-19 8-19 18 v6 c0 10 8 18 19 18 h304 c11 0 19-8 19-18 v-6 c0-10-8-18-19-18 h-4 v-5 c0-12-6-22-20-30 c-40-22-66-60-68-102 Z" />
        </clipPath>
      </defs>

      {/* Classic ivory Chess Pawn body */}
      <path
        d="M196 312 C194 354 168 392 128 414 C114 422 108 432 108 444 v5 h-4 c-11 0-19 8-19 18 v6 c0 10 8 18 19 18 h304 c11 0 19-8 19-18 v-6 c0-10-8-18-19-18 h-4 v-5 c0-12-6-22-20-30 c-40-22-66-60-68-102 Z"
        fill={`url(#${gIvory})`}
      />
      <g clipPath={`url(#${cBody})`}>
        <path d="M286 308 C296 364 326 404 420 432 v66 H298 C312 442 282 376 272 308 Z" fill="#b49562" opacity="0.58" />
        <path d="M210 326 C204 364 182 394 148 416 C172 402 196 378 220 332 Z" fill="#ffffff" opacity="0.9" />
        <rect x="82" y="450" width="348" height="42" fill="#9c7e4c" opacity="0.22" />
      </g>
      <path
        d="M196 312 C194 354 168 392 128 414 C114 422 108 432 108 444 v5 h-4 c-11 0-19 8-19 18 v6 c0 10 8 18 19 18 h304 c11 0 19-8 19-18 v-6 c0-10-8-18-19-18 h-4 v-5 c0-12-6-22-20-30 c-40-22-66-60-68-102 Z"
        stroke="#141110"
        strokeWidth="11"
      />
      <path d="M110 449 H402" stroke="#141110" strokeWidth="9" />
      <rect x="158" y="290" width="196" height="30" rx="15" fill={`url(#${gCollar})`} stroke="#141110" strokeWidth="10" />
      <path d="M180 300 H306" stroke="#ffffff" strokeWidth="4.5" opacity="0.65" />

      {/* Sweeping Straw Hat underside */}
      <g transform="rotate(-3 256 164)">
        <path
          d="M44 184 C44 102 134 70 256 70 C378 70 468 102 468 184 C468 228 418 258 356 262 L156 262 C94 258 44 228 44 184 Z"
          fill={`url(#${gStrawUnder})`}
          stroke="#141110"
          strokeWidth="11"
        />
        <path d="M72 200 C90 140 162 118 256 118 C350 118 422 140 440 200 C420 238 364 252 256 252 C148 252 92 238 72 200 Z" fill="#75491c" opacity="0.45" />
      </g>

      {/* Luffy's head & intense grin */}
      <path
        d="M174 144 L98 164 L142 180 L86 208 L138 216 L108 244 L156 242 L142 264 L184 250 L328 250 L370 264 L356 242 L404 244 L374 216 L426 208 L370 180 L414 164 L338 144 Q256 120 174 144 Z"
        fill={`url(#${gHair})`}
        stroke="#141110"
        strokeWidth="9"
      />
      <path d="M178 212 C156 208 156 250 182 256" fill={`url(#${gSkin})`} stroke="#141110" strokeWidth="8.5" />
      <path d="M334 212 C356 208 356 250 330 256" fill={`url(#${gSkin})`} stroke="#141110" strokeWidth="8.5" />
      <path d="M170 224 C164 230 166 242 174 244 M174 232 L168 236" stroke="#804b2d" strokeWidth="3.8" />
      <path d="M342 224 C348 230 346 242 338 244 M338 232 L344 236" stroke="#804b2d" strokeWidth="3.8" />
      <path d="M178 162 C176 226 186 264 218 287 C236 299 276 299 294 287 C326 264 336 226 334 162 Z" fill={`url(#${gSkin})`} stroke="#141110" strokeWidth="9.5" />
      <path d="M234 196 Q256 212 278 196 L266 232 Q256 238 246 232 Z" fill="#b86c48" opacity="0.46" />
      <path d="M192 266 Q256 298 320 266 Q294 295 256 295 Q218 295 192 266 Z" fill="#b36e49" opacity="0.42" />

      {/* Wide intense eyes & sharp furrowed V-brow */}
      <circle cx="215" cy="222" r="24" fill="#ffffff" stroke="#141110" strokeWidth="6.5" />
      <circle cx="217" cy="222" r="13.2" fill="#0f1014" />
      <circle cx="297" cy="222" r="24" fill="#ffffff" stroke="#141110" strokeWidth="6.5" />
      <circle cx="295" cy="222" r="13.2" fill="#0f1014" />
      <path d="M188 186 L244 205 L254 214" stroke="#141110" strokeWidth="6.8" />
      <path d="M324 186 L268 205 L258 214" stroke="#141110" strokeWidth="6.8" />
      <path d="M244 189 L250 202 M268 189 L262 202" stroke="#5e2e1c" strokeWidth="3.6" opacity="0.8" />
      <path d="M258 220 L252 241 L264 241" stroke="#141110" strokeWidth="4.5" />
      <path d="M238 242 H274" stroke="#6b3722" strokeWidth="3" opacity="0.52" />

      {/* Mischievous grin + corner tooth notch */}
      <path d="M192 249 Q256 266 320 249 C312 281 288 290 256 290 C224 290 200 281 192 249 Z" fill="#ffffff" stroke="#141110" strokeWidth="6.5" />
      <path d="M202 259 Q256 273 310 259" stroke="#b9b5b2" strokeWidth="4" opacity="0.55" />
      <path d="M300 256 v-7 h11 v5" fill="#ffffff" stroke="#141110" strokeWidth="4.2" />
      <path d="M186 247 L194 251 M324 243 L322 253" stroke="#3a1c12" strokeWidth="3.6" />

      {/* Jagged bangs */}
      <path
        d="M168 142 L176 184 L194 162 L206 189 L224 160 L246 190 L256 165 L278 194 L288 160 L314 188 L322 162 L338 186 L344 142 Q256 122 168 142 Z"
        fill={`url(#${gHair})`}
        stroke="#141110"
        strokeWidth="7.5"
      />
      <path d="M214 150 L224 165 M268 150 L274 168 M310 152 L302 166" stroke="#3a455e" strokeWidth="4" opacity="0.65" />

      {/* Golden Straw Hat crown, swept brim & crimson ribbon */}
      <g transform="rotate(-3 256 138)">
        <path
          d="M44 184 C48 108 136 70 256 70 C376 70 464 108 468 184 C442 142 364 116 256 116 C148 116 70 142 44 184 Z"
          fill={`url(#${gStrawBrim})`}
          stroke="#141110"
          strokeWidth="11"
        />
        <path d="M68 150 C112 104 180 86 256 86 C332 86 400 104 444 150" stroke="#ffe7a3" strokeWidth="5.5" opacity="0.58" />
        <path
          d="M142 100 C144 42 186 20 256 20 C326 20 368 42 370 100 Q256 76 142 100 Z"
          fill={`url(#${gStrawDome})`}
          stroke="#141110"
          strokeWidth="11"
        />
        <path d="M168 58 C184 34 214 29 248 29" stroke="#fff2b5" strokeWidth="8" opacity="0.72" />
        <circle cx="192" cy="44" r="3" fill="#4f3010" opacity="0.7" />
        <circle cx="316" cy="36" r="3.5" fill="#4f3010" opacity="0.75" />
        <circle cx="332" cy="44" r="2.8" fill="#4f3010" opacity="0.7" />
        <circle cx="212" cy="104" r="3" fill="#4f3010" opacity="0.6" />
        <circle cx="378" cy="112" r="3" fill="#4f3010" opacity="0.6" />
        <path d="M140 78 Q256 54 372 78 L372 104 Q256 80 140 104 Z" fill={`url(#${gRibbon})`} stroke="#141110" strokeWidth="9.5" />
        <path d="M168 84 Q214 74 256 74" stroke="#ff828c" strokeWidth="4.5" opacity="0.55" />
      </g>
    </svg>
  );
}
