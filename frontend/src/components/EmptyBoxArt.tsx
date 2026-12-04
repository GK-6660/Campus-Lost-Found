/** 空状态插画：一只打开的盒子、一枚放大镜和一片叶子。 */

export default function EmptyBoxArt({ size = 180 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size * 0.72}
      viewBox="0 0 180 130"
      fill="none"
      aria-hidden="true"
    >
      <ellipse cx="92" cy="112" rx="58" ry="9" fill="#EADFD2" />
      <path
        d="M52 62h76l-7 42a6 6 0 0 1-6 5H65a6 6 0 0 1-6-5l-7-42Z"
        fill="#F6E4D7"
        stroke="#C98560"
        strokeWidth="2"
      />
      <path d="M52 62 42 45l24 9 14 8H52Z" fill="#FFFDF9" stroke="#C98560" strokeWidth="2" strokeLinejoin="round" />
      <path d="M128 62 138 45l-24 9-14 8h28Z" fill="#FFFDF9" stroke="#C98560" strokeWidth="2" strokeLinejoin="round" />
      <path d="M64 62V49a26 26 0 0 1 52 0v13" stroke="#C98560" strokeWidth="2" />
      <circle cx="112" cy="46" r="17" fill="#FFFDF9" stroke="#4F7A5A" strokeWidth="2.4" />
      <circle cx="112" cy="46" r="9" fill="#E7EFE6" stroke="#4F7A5A" strokeWidth="2" />
      <path d="m124.5 58.5 10 10" stroke="#4F7A5A" strokeWidth="2.8" strokeLinecap="round" />
      <path
        d="M35 42c-5-9-1-18 8-19 2 8-1 14-8 19Z"
        fill="#E7EFE6"
        stroke="#4F7A5A"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M35 42c1-6 4-10 8-13" stroke="#4F7A5A" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="83" cy="84" r="2" fill="#C98560" />
      <circle cx="100" cy="84" r="2" fill="#C98560" />
      <circle cx="91.5" cy="91" r="2" fill="#C98560" />
    </svg>
  );
}
