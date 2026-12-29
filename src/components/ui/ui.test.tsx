import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, Cell, Field, InfoTip, SimpleSelect, ToggleGroup, ToggleGroupItem } from './index'

describe('Button', () => {
  it('is a plain button, black when primary and outlined otherwise', () => {
    render(
      <>
        <Button variant="primary">Play</Button>
        <Button className="w-full">Reset</Button>
      </>,
    )
    const play = screen.getByRole('button', { name: 'Play' })
    expect(play).toHaveAttribute('type', 'button')
    expect(play).toHaveClass('bg-primary', 'text-primary-fg')
    expect(screen.getByRole('button', { name: 'Reset' })).toHaveClass('border-border', 'bg-bg', 'w-full')
  })

  it('does nothing while disabled', async () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Off
      </Button>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Off' }), { pointerEventsCheck: 0 })
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('SimpleSelect', () => {
  const options = [
    { value: 'default', label: 'System default' },
    { value: 'airpods', label: 'AirPods' },
  ]

  it('shows the label of the selected value', () => {
    render(<SimpleSelect aria-label="Output" value="airpods" onValueChange={() => {}} options={options} />)
    expect(screen.getByRole('combobox', { name: 'Output' })).toHaveTextContent('AirPods')
  })

  it('shows the placeholder when nothing is selected', () => {
    render(
      <SimpleSelect aria-label="Input" value="" placeholder="Choose" onValueChange={() => {}} options={options} />,
    )
    expect(screen.getByRole('combobox', { name: 'Input' })).toHaveTextContent('Choose')
  })
})

describe('Cell', () => {
  it('gives the active cell the black border', () => {
    render(
      <>
        <Cell>A</Cell>
        <Cell active>B</Cell>
      </>,
    )
    expect(screen.getByText('A')).toHaveClass('border-border')
    expect(screen.getByText('B')).toHaveClass('border-fg-emphasis')
  })
})

describe('ToggleGroup', () => {
  it('marks the pressed item', async () => {
    render(
      <ToggleGroup type="single" defaultValue="normal" aria-label="Buffer">
        <ToggleGroupItem value="normal">Normal</ToggleGroupItem>
        <ToggleGroupItem value="long">Long</ToggleGroupItem>
      </ToggleGroup>,
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Long' }))
    expect(screen.getByRole('radio', { name: 'Long' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Normal' })).not.toBeChecked()
  })
})

describe('InfoTip', () => {
  it('opens an explanation popover from the "?" button', async () => {
    render(<InfoTip label="Output">Where the sound plays.</InfoTip>)
    expect(screen.queryByText('Where the sound plays.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'About Output' }))
    expect(screen.getByRole('dialog', { name: 'Output' })).toHaveTextContent('Where the sound plays.')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('opens on mouse hover, closes on leave, and a click pins it open', async () => {
    const user = userEvent.setup()
    render(<InfoTip label="Buffer">Smooths out timing.</InfoTip>)
    const trigger = screen.getByRole('button', { name: 'About Buffer' })

    await user.hover(trigger)
    expect(await screen.findByRole('dialog', { name: 'Buffer' })).toBeInTheDocument()
    // Hover-opened: focus stays where it was.
    expect(trigger).not.toHaveFocus()
    await user.unhover(trigger)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await user.hover(trigger)
    await screen.findByRole('dialog')
    await user.click(trigger)
    await user.unhover(trigger)
    await new Promise((r) => setTimeout(r, 300))
    expect(screen.getByRole('dialog')).toHaveTextContent('Smooths out timing.')

    await user.click(trigger)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('sits next to the label of a Field without becoming part of it', async () => {
    render(
      <Field label="Volume:" htmlFor="volume" hint="From 0 to 100" info="How loud it plays.">
        <input id="volume" />
      </Field>,
    )
    expect(screen.getByLabelText('Volume:')).toHaveAttribute('id', 'volume')
    expect(screen.getByText('From 0 to 100')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'About Volume' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('How loud it plays.')
  })
})
