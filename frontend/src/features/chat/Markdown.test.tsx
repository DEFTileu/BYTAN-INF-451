import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Markdown } from './Markdown'

describe('Markdown', () => {
  it('renders bold, lists and paragraphs the assistant writes', () => {
    const { container } = render(
      <Markdown
        text={'**План (3 курс):**\n- MDE172\n- CSS410\n\n1. one\n2. two\n\nДальше `INF420`.'}
      />,
    )
    expect(screen.getByText('План (3 курс):').tagName).toBe('STRONG')
    expect(container.querySelectorAll('ul li')).toHaveLength(2)
    expect(container.querySelectorAll('ol li')).toHaveLength(2)
    expect(screen.getByText('INF420').tagName).toBe('CODE')
  })

  it('never turns text into HTML', () => {
    const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> **ok**'} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>')
  })

  it('leaves an unclosed marker as text while the answer streams', () => {
    const { container } = render(<Markdown text={'**Учебный пла'} />)
    expect(container.querySelector('strong')).toBeNull()
    expect(container.textContent).toBe('**Учебный пла')
  })
})
