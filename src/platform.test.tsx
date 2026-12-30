import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { HowItWorks } from './components/how-it-works'
import { inputNotices, statusMessage } from './components/messages'
import { PageHeader } from './components/page-header'

vi.mock('./platform', () => ({ DESKTOP: true }))

const WEB_ONLY = /your browser|this browser|browsers have|in chrome|this site|address bar|reload the page|the browser|browser to needle|worklet|MediaStream/i

it('does not send users of the Mac app to browser settings', () => {
  const base = { failure: null, outputs: [], outputId: 'default' }
  const messages = [
    statusMessage({ ...base, status: 'needs-permission' }),
    statusMessage({ ...base, status: 'permission-denied' }),
    statusMessage({ ...base, status: 'error', failure: 'unknown' }),
  ]
  for (const message of messages) expect(message).not.toMatch(WEB_ONLY)
  expect(messages[0]).toContain('macOS will call it a microphone')
  expect(messages[1]).toContain('Privacy & Security')

  const info = { mode: 'full', inputRate: 48000, contextRate: 48000, outputRate: 48000, channels: 2 } as const
  expect(inputNotices({ inputs: [], inputId: null, info: { ...info, warnings: ['echo-cancellation'] } })).toEqual([
    'Something still changes the sound: echo cancellation. Restart Needle.',
  ])
})

it('talks about the Mac where the web version talks about the browser', () => {
  render(<PageHeader />)
  expect(screen.getByText(/Everything happens on your Mac/)).toBeInTheDocument()

  render(<HowItWorks />)
  fireEvent.click(screen.getByRole('button', { name: /quality is lost/ }))
  const lost = screen.getByRole('region', { name: /quality is lost/ })
  expect(lost).toHaveTextContent('Match the sample rate')
  expect(lost).toHaveTextContent('Choose “Exclusive”')
  expect(lost).not.toHaveTextContent('Audio MIDI Setup')
  fireEvent.click(screen.getByRole('button', { name: /quality is lost/ }))
  for (const name of [/slightly late/, /asks for the microphone/, /clicks and gaps/, /quality is lost/, /your headphones/, /path of the sound/]) {
    const topic = screen.getByRole('button', { name })
    fireEvent.click(topic)
    // Except where it explains the backup engine.
    const text = screen.getByRole('region', { name }).textContent.replace(/Backup engine\..*$/, '')
    expect(text).not.toMatch(WEB_ONLY)
  }
})
