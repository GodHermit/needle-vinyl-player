import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  Badge,
  Button,
  Cell,
  CellRow,
  Field,
  Hint,
  InfoTip,
  Input,
  InputGroup,
  InputGroupText,
  SimpleSelect,
  Switch,
  ToggleGroup,
  ToggleGroupItem,
} from './index'

describe('Button', () => {
  it('renders the primary (black) variant', () => {
    render(<Button variant="primary">Reset</Button>)
    const btn = screen.getByRole('button', { name: 'Reset' })
    expect(btn).toHaveAttribute('type', 'button')
    expect(btn).toHaveAttribute('data-variant', 'primary')
    expect(btn.className).toContain('bg-primary')
    expect(btn.className).toContain('text-primary-fg')
  })

  it('defaults to the outline variant and merges className', () => {
    render(<Button className="w-full">Randomize</Button>)
    const btn = screen.getByRole('button', { name: 'Randomize' })
    expect(btn).toHaveAttribute('data-variant', 'outline')
    expect(btn.className).toContain('border-border')
    expect(btn.className).toContain('bg-bg')
    expect(btn.className).toContain('w-full')
  })

  it('supports ghost/secondary variants, sizes and disabled state', async () => {
    const onClick = vi.fn()
    render(
      <>
        <Button variant="ghost" size="icon" aria-label="More">
          ⋮
        </Button>
        <Button variant="secondary" disabled onClick={onClick}>
          Off
        </Button>
      </>,
    )
    expect(screen.getByRole('button', { name: 'More' }).className).toContain('size-10')
    const off = screen.getByRole('button', { name: 'Off' })
    expect(off).toBeDisabled()
    expect(off.className).toContain('bg-surface-2')
    await userEvent.click(off)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('renders its child with asChild', () => {
    render(
      <Button asChild variant="primary">
        <a href="#x">Link</a>
      </Button>,
    )
    const link = screen.getByRole('link', { name: 'Link' })
    expect(link.className).toContain('bg-primary')
  })
})

describe('SimpleSelect', () => {
  const options = [
    { value: 'default', label: 'System default', description: 'Follows macOS' },
    { value: 'airpods', label: 'AirPods' },
    { value: 'speakers', label: 'Speakers', disabled: true },
  ]

  it('shows the label of the selected value in the trigger', () => {
    render(<SimpleSelect aria-label="Output" value="airpods" onValueChange={() => {}} options={options} />)
    const trigger = screen.getByRole('combobox', { name: 'Output' })
    expect(trigger).toHaveTextContent('AirPods')
    expect(trigger).not.toHaveTextContent('macOS')
  })

  it('shows the placeholder when nothing is selected and supports groups', () => {
    render(
      <SimpleSelect
        aria-label="Turntable"
        placeholder="Pick a turntable"
        groups={[{ label: 'Inputs', options: [{ value: 'usb', label: 'USB Audio CODEC' }] }]}
      />,
    )
    expect(screen.getByRole('combobox', { name: 'Turntable' })).toHaveTextContent('Pick a turntable')
  })
})

describe('Switch', () => {
  it('toggles when the label is clicked (controlled)', async () => {
    const onChange = vi.fn()
    function Harness() {
      const [on, setOn] = useState(false)
      return (
        <Switch
          label="Animate"
          checked={on}
          onCheckedChange={(v) => {
            setOn(v)
            onChange(v)
          }}
        />
      )
    }
    render(<Harness />)
    const sw = screen.getByRole('switch', { name: 'Animate' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(screen.getByText('Animate'))
    expect(sw).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'false')
    expect(onChange).toHaveBeenNthCalledWith(1, true)
    expect(onChange).toHaveBeenNthCalledWith(2, false)
  })

  it('renders without a label (uncontrolled)', async () => {
    render(<Switch aria-label="Group" defaultChecked />)
    const sw = screen.getByRole('switch', { name: 'Group' })
    expect(sw).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(sw)
    expect(sw).toHaveAttribute('aria-checked', 'false')
  })
})

describe('Cell', () => {
  it('marks the active cell with the black border + shadow', () => {
    render(
      <CellRow data-testid="row">
        <Cell>A</Cell>
        <Cell active>B</Cell>
        <Cell highlighted>C</Cell>
      </CellRow>,
    )
    const a = screen.getByText('A')
    const b = screen.getByText('B')
    expect(a).not.toHaveAttribute('data-active')
    expect(a.className).toContain('border-border')
    expect(a.className).not.toContain('shadow-cell')
    expect(b).toHaveAttribute('data-active')
    expect(b.className).toContain('border-fg-emphasis')
    expect(b.className).toContain('shadow-cell')
    expect(b.className).toContain('z-10')
    expect(screen.getByText('C').className).toContain('bg-surface-2')
    expect(screen.getByTestId('row').className).toContain('[&>*:not(:first-child)]:-ml-0.5')
  })

  it('can render as a button', () => {
    render(
      <Cell asChild active>
        <button type="button">Q</button>
      </Cell>,
    )
    expect(screen.getByRole('button', { name: 'Q' })).toHaveAttribute('data-active')
  })
})

describe('misc', () => {
  it('renders Field + InputGroup with a count badge', () => {
    render(
      <Field label="Volume:" htmlFor="volume" hint="From 0 to 100">
        <InputGroup>
          <Input id="volume" defaultValue="80" />
          <InputGroupText>80%</InputGroupText>
        </InputGroup>
      </Field>,
    )
    expect(screen.getByLabelText('Volume:')).toHaveValue('80')
    expect(screen.getByText('80%')).toBeInTheDocument()
    expect(screen.getByText('From 0 to 100')).toBeInTheDocument()
  })

  it('renders ToggleGroup, Badge and Hint without a TooltipProvider', async () => {
    render(
      <>
        <ToggleGroup type="single" defaultValue="number" aria-label="Units">
          <ToggleGroupItem value="number">01</ToggleGroupItem>
          <ToggleGroupItem value="letter">A</ToggleGroupItem>
        </ToggleGroup>
        <Hint content="Signal in">
          <Badge variant="signal-in">K</Badge>
        </Hint>
      </>,
    )
    const letter = screen.getByRole('radio', { name: 'A' })
    expect(letter).toHaveAttribute('data-state', 'off')
    await userEvent.click(letter)
    expect(letter).toHaveAttribute('data-state', 'on')
    expect(screen.getByText('K').className).toContain('bg-signal-in')
  })
})

describe('InfoTip', () => {
  it('opens an explanation popover from the "?" button', async () => {
    render(<InfoTip label="Output">Where the sound plays.</InfoTip>)
    expect(screen.queryByText('Where the sound plays.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'About Output' }))
    expect(screen.getByRole('dialog', { name: 'Output' })).toHaveTextContent(
      'Where the sound plays.',
    )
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

  it('is added after Field and Switch labels via `info`, keeping the label association', async () => {
    render(
      <>
        <Field label="Volume:" htmlFor="pb" info="How loud it plays.">
          <Input id="pb" />
        </Field>
        <Switch label="Animate" info="Plays the signal path." />
      </>,
    )
    expect(screen.getByLabelText('Volume:')).toHaveAttribute('id', 'pb')
    expect(screen.getByRole('switch', { name: 'Animate' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'About Volume' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('How loud it plays.')
    expect(screen.getByRole('button', { name: 'About Animate' })).toBeInTheDocument()
  })
})
