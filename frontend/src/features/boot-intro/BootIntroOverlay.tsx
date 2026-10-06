import type { Ref } from 'react'

import { CHECK_PATH, LOOP_PATH, MARK_VIEW_BOX, WAVE_PATH } from '@/features/boot-intro/markPaths'

import '@/features/boot-intro/BootIntro.css'

const DRAW_STROKE =
  'M324 494C322 462 336 431 362 430C385 429 399 449 396 468C393 486 372 497 352 506C326 518 296 528 280 543C266 557 270 580 290 590C306 597 324 593 338 586M338 538C352 568 368 598 392 592C420 585 440 548 458 524C472 505 486 489 501 489C528 489 546 528 562 556C574 576 586 590 604 590C622 590 634 572 648 548C660 528 672 504 683 486'
const CHECK_LEFT_ARM = 'M664 425L698 476'
const CHECK_RIGHT_ARM = 'M698 476C715 456 738 436 763 423'
const PULSE_STROKE = `${DRAW_STROKE}C688 480 693 478 ${CHECK_RIGHT_ARM.slice(1)}`

/**
 * The boot intro's markup: the dark plate, the grid, the glow, the constraint network, and the
 * mark and wordmark that fly into the header. Static — `runBootIntro` (engine.ts) finds the parts
 * by their `data-bi` hooks and animates them.
 */
export function BootIntroOverlay({ ref }: { ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} data-bi="overlay" aria-hidden="true" className="boot-intro">
      <div data-bi="bg" className="boot-intro-bg" />
      <div data-bi="grid" className="boot-intro-grid" />
      <div data-bi="glow" className="boot-intro-glow" />
      <svg data-bi="net" viewBox="-800 -500 1600 1000" className="boot-intro-net">
        <g className="boot-intro-cell">
          <rect data-bi-cell="" x="-352" y="-160" width="64" height="64" opacity="0" />
          <rect data-bi-cell="" x="288" y="160" width="64" height="64" opacity="0" />
        </g>
        <g className="boot-intro-lines">
          <path data-bi-net="" d="M-416 -224H-288V-96" />
          <path data-bi-net="" d="M224 -224H352" />
          <path data-bi-net="" d="M288 96V224H416" />
        </g>
        <g className="boot-intro-nodes">
          <circle data-bi-node="0 0" cx="-416" cy="-224" r="2.5" opacity="0" />
          <circle data-bi-node="0 0.5" cx="-288" cy="-224" r="2.5" opacity="0" />
          <circle data-bi-node="0 0.92" cx="-288" cy="-96" r="2.5" opacity="0" />
          <circle data-bi-node="1 0" cx="224" cy="-224" r="2.5" opacity="0" />
          <circle data-bi-node="1 0.92" cx="352" cy="-224" r="2.5" opacity="0" />
          <circle data-bi-node="2 0" cx="288" cy="96" r="2.5" opacity="0" />
          <circle data-bi-node="2 0.5" cx="288" cy="224" r="2.5" opacity="0" />
        </g>
        <circle
          data-bi-node="2 0.92"
          data-bi-result=""
          cx="416"
          cy="224"
          r="3"
          opacity="0"
          className="boot-intro-result"
        />
      </svg>
      <div className="boot-intro-stage">
        <div data-bi="mark" className="boot-intro-mark">
          <div data-bi="markIn" className="boot-intro-mark-in">
            <svg viewBox={MARK_VIEW_BOX}>
              <defs>
                <mask
                  id="bi-mp"
                  maskUnits="userSpaceOnUse"
                  x="200"
                  y="370"
                  width="640"
                  height="280"
                >
                  <path
                    data-bi="draw"
                    d={DRAW_STROKE}
                    fill="none"
                    stroke="white"
                    strokeWidth="52"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </mask>
                <mask
                  id="bi-mc"
                  maskUnits="userSpaceOnUse"
                  x="600"
                  y="370"
                  width="220"
                  height="180"
                >
                  <path
                    data-bi="armL"
                    d={CHECK_LEFT_ARM}
                    fill="none"
                    stroke="white"
                    strokeWidth="44"
                    strokeLinecap="round"
                  />
                  <path
                    data-bi="armR"
                    d={CHECK_RIGHT_ARM}
                    fill="none"
                    stroke="white"
                    strokeWidth="44"
                    strokeLinecap="round"
                  />
                </mask>
                <mask
                  id="bi-mpulse"
                  maskUnits="userSpaceOnUse"
                  x="200"
                  y="370"
                  width="640"
                  height="280"
                >
                  <path
                    data-bi="pulse"
                    d={PULSE_STROKE}
                    fill="none"
                    stroke="white"
                    strokeWidth="52"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </mask>
                <radialGradient id="bi-tg">
                  <stop offset="0" stopOpacity="0.95" className="boot-intro-tip-core" />
                  <stop offset="0.35" stopOpacity="0.45" className="boot-intro-tip-mid" />
                  <stop offset="1" stopOpacity="0" className="boot-intro-tip-edge" />
                </radialGradient>
                <radialGradient id="bi-cg">
                  <stop offset="0" stopOpacity="0.9" className="boot-intro-check-stop" />
                  <stop offset="1" stopOpacity="0" className="boot-intro-check-stop" />
                </radialGradient>
              </defs>
              <circle
                data-bi="cyan"
                cx="716"
                cy="452"
                r="84"
                fill="url(#bi-cg)"
                opacity="0"
                className="boot-intro-cyan"
              />
              <circle
                data-bi="ring"
                cx="720"
                cy="448"
                r="14"
                opacity="0"
                className="boot-intro-ring"
              />
              <g data-bi="purpleG" mask="url(#bi-mp)" className="boot-intro-ink">
                <path d={LOOP_PATH} />
                <path d={WAVE_PATH} />
              </g>
              <g data-bi="checkG" mask="url(#bi-mc)" className="boot-intro-check">
                <path d={CHECK_PATH} />
              </g>
              <g data-bi="pulseG" mask="url(#bi-mpulse)" fill="white" opacity="0">
                <path d={LOOP_PATH} />
                <path d={WAVE_PATH} />
                <path d={CHECK_PATH} />
              </g>
              <circle data-bi="tip2" cx="324" cy="494" r="16" fill="url(#bi-tg)" opacity="0" />
              <circle data-bi="tip" cx="324" cy="494" r="24" fill="url(#bi-tg)" opacity="0" />
            </svg>
          </div>
        </div>
        <div data-bi="word" className="boot-intro-word">
          BYTAN
        </div>
      </div>
    </div>
  )
}
