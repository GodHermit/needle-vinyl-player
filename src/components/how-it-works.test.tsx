import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { HowItWorks } from './how-it-works'

describe('HowItWorks', () => {
  it('lists its topics, all closed', () => {
    render(<HowItWorks />)
    const topics = within(screen.getByRole('region', { name: 'How it works:' })).getAllByRole('button')
    expect(topics).toHaveLength(7)
    for (const topic of topics) expect(topic).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens topics next to each other and closes them again', async () => {
    const user = userEvent.setup()
    render(<HowItWorks />)
    const late = screen.getByRole('button', { name: 'Why the music comes slightly late' })
    const sound = screen.getByRole('button', { name: 'What the sound settings change' })
    await user.click(late)
    await user.click(sound)
    expect(screen.getByText(/normally 0\.6 seconds/)).toBeInTheDocument()
    expect(screen.getByText(/goes through ten filters/)).toBeInTheDocument()

    await user.click(late)
    expect(screen.queryByText(/normally 0\.6 seconds/)).not.toBeInTheDocument()
    expect(sound).toHaveAttribute('aria-expanded', 'true')
  })
  it('gives the figures the engine really uses', async () => {
    const user = userEvent.setup()
    render(<HowItWorks />)
    await user.click(screen.getByRole('button', { name: 'In depth: formats and the path of the sound' }))
    expect(screen.getByRole('row', { name: /^Buffer 32-bit float stereo; off, 100 ms, 300 ms, 600 ms, 1500 ms$/ })).toBeInTheDocument()
    expect(screen.getByText(/below −50 dBFS for at least 2 seconds/)).toHaveTextContent('a crossfade of 10 ms')
    expect(screen.getByText(/10 peaking filters in a row, from 55 Hz to 12 kHz, each up to ±12 dB/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'In depth: where quality is lost' }))
    expect(screen.getByText(/5 ms when the music starts or the buffer runs empty, 10 ms when/)).toBeInTheDocument()
  })
})
