interface CountdownRingProps {
  progress: number
  color: string
  value: string
  unit: string
  size?: number
}

export function CountdownRing({ progress, color, value, unit, size = 118 }: CountdownRingProps) {
  const thickness = 8
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(1, Math.max(0, progress))

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="origin-center -rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={thickness}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          style={{ transition: 'stroke-dashoffset 0.6s linear' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{value}</span>
        <span className="muted mt-1 text-[10px] font-medium tracking-wider uppercase">{unit}</span>
      </div>
    </div>
  )
}
