import { useEffect, useState } from 'react'

/**
 * The element matching `selector` that lies under a horizontal line across the viewport, `line`
 * being its distance from the top as a share of the viewport height. While the line is between two
 * matches the last one stays.
 */
export function useCrossing(selector: string, line: number): HTMLElement | null {
  const [under, setUnder] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setUnder(entry.target as HTMLElement)
        }
      },
      { rootMargin: `-${line}% 0px -${100 - line}% 0px` },
    )
    document.querySelectorAll(selector).forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [selector, line])
  return under
}
