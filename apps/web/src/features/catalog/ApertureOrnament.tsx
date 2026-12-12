import { useId } from 'react';
import { BotanicalSpray } from '../../components/BotanicalSpray';

export function ApertureOrnament() {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      className="aperture-ornament"
      viewBox="0 0 800 800"
      overflow="visible"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <filter id={`${id}-wash`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".025 .04"
            numOctaves="3"
            seed="9"
            result="grain"
          />
          <feDisplacementMap in="SourceGraphic" in2="grain" scale="17" />
        </filter>
      </defs>
      <g filter={`url(#${id}-wash)`} opacity=".32">
        <path
          d="M657 74Q718 87 753 155T806 275Q849 336 810 410Q840 449 805 506L748 537L661 120Z"
          fill="var(--lens-violet)"
        />
        <path
          d="M711 582Q789 595 764 665Q748 706 698 732Q681 780 614 768Q557 829 492 797L507 744L711 582Z"
          fill="var(--lens-sage)"
        />
        <path d="M487 21Q528-12 570 22Q625 6 649 54L608 98L487 21Z" fill="var(--lens-blue)" />
      </g>
      <g transform="translate(580 -72) rotate(15 82 160) scale(.95)">
        <BotanicalSpray />
      </g>
      <g transform="translate(450 625) rotate(-35 82 160) scale(.85)">
        <BotanicalSpray />
      </g>
      <g
        className="aperture-turn-arrows"
        stroke="var(--lens-edge)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M827 325Q818 269 789 225M789 225L791 243M789 225L806 232" />
        <path d="M826 475Q817 541 782 583M782 583L798 575M782 583L786 565" />
      </g>
      <path
        d="m782 390 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z"
        fill="#d4b573"
        stroke="var(--lens-glint)"
        strokeWidth="1"
      />
    </svg>
  );
}
