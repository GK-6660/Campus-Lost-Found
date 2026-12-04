/** 品牌标记：暖色圆角方块里的一枚放大镜。 */

export default function Logo({ size = 44 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        background: "linear-gradient(145deg, #cf7448 0%, #b9552c 55%, #a94824 100%)",
        display: "grid",
        placeItems: "center",
        flex: "0 0 auto",
        boxShadow: "0 8px 18px rgba(169, 72, 36, 0.24)",
      }}
    >
      <svg width={size * 0.58} height={size * 0.58} viewBox="0 0 24 24" fill="none">
        <circle cx="10.4" cy="10.4" r="5.7" stroke="#fff" strokeWidth="2" />
        <path d="M14.7 14.7 20 20" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <path d="M8.2 10.9c.7-.9 1.6-1.3 2.4-1.3 1 0 1.7.5 2.2 1.2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}
