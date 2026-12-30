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
    expect(screen.getByText('Your USB turntable, on any speakers or headphones.')).toBeInTheDocument()
  })

  it('explains what the app does and how to use it', () => {
    render(<PageHeader />)
    expect(screen.getByText(/^A computer does not play a USB turntable by itself/)).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getAllByRole('heading', { level: 2 }).map((step) => step.textContent)).toEqual([
      '1. Plug in',
      '2. Choose an output',
      '3. Press Play',
    ])
    expect(screen.getByText(/Nothing is recorded or sent over the internet/)).toBeInTheDocument()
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
      'https://olehproidakov.com',
    )
  })
})
