import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageHeader } from './page-header'
import { PageFooter } from './page-footer'

describe('PageHeader', () => {
  it('renders the display title and the lead', () => {
    render(<PageHeader />)
    const title = screen.getByRole('heading', { level: 1, name: 'Needle' })
    expect(title.className).toContain('font-light')
    expect(title.className).toContain('text-[calc(1.625rem+4.5vw)]')
    expect(screen.getByText('Listen to your turntable through any output.')).toBeInTheDocument()
  })

  it('merges className onto the header', () => {
    render(<PageHeader className="pb-6" />)
    expect(screen.getByRole('banner')).toHaveClass('text-center', 'pb-6')
  })
})

describe('PageFooter', () => {
  it('renders the credit line', () => {
    render(<PageFooter />)
    const footer = screen.getByRole('contentinfo')
    expect(footer).toHaveTextContent('Made with 🖤 by Oleh Proidakov.')
    expect(screen.getByRole('img', { name: 'love' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Oleh Proidakov' })).toHaveAttribute(
      'href',
      'https://olehproidakov.pp.ua',
    )
  })
})
