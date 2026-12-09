export default function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const sizeMap = {
    sm: 'text-2xl',
    md: 'text-3xl',
    lg: 'text-5xl',
  }
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span
        className={`wordmark leading-none ${sizeMap[size]}`}
        style={{ color: '#f0ece4' }}
      >
        hercoach.jess
      </span>
      {size !== 'sm' && (
        <span
          className="wordmark-tagline text-[10px]"
          style={{ color: 'rgba(240,236,228,0.45)' }}
        >
          Less restriction. More you.
        </span>
      )}
    </div>
  )
}
