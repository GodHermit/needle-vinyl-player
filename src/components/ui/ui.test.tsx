import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button, ChoiceGroup, ChoiceItem, Field, InfoTip, SimpleSelect } from './index'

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

describe('ChoiceGroup', () => {
  const setup = () => {
    const onChange = vi.fn()
    render(
      <ChoiceGroup value="a" onValueChange={onChange} aria-label="Output">
        <ChoiceItem value="a">A</ChoiceItem>
        <ChoiceItem value="b">B</ChoiceItem>
      </ChoiceGroup>,
    )
    return onChange
  }

  it('reports a new choice, and always keeps one', async () => {
    const onChange = setup()
    expect(screen.getByRole('radio', { name: 'A' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'A' }))
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('radio', { name: 'B' }))
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('chooses with Enter, not with the arrow keys alone', async () => {
    const onChange = setup()
    await userEvent.tab()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'B' })).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.keyboard('{Enter}')
    expect(onChange).toHaveBeenCalledWith('b')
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
      <Field label="Volume:" htmlFor="volume" info="How loud it plays.">
        <input id="volume" />
      </Field>,
    )
    expect(screen.getByLabelText('Volume:')).toHaveAttribute('id', 'volume')
    await userEvent.click(screen.getByRole('button', { name: 'About Volume' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('How loud it plays.')
  })
})
