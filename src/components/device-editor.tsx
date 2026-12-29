import { useId, useRef, useState } from 'react'
import { PencilIcon } from 'lucide-react'
import { cn } from '../lib/cn'
import type { Look } from '../state/looks'
import { DEVICE_ICONS } from './device-icons'
import type { DeviceIcon } from './device-icons'
import { Button, ChoiceGroup, ChoiceItem, Field, Input, Popover, PopoverContent, PopoverTrigger } from './ui'
import { focusRing } from './ui/styles'

export interface DeviceEditorProps {
  /** The name on screen now. */
  name: string
  /** What the device calls itself. */
  ownName: string
  /** The icon on screen now. */
  icon: DeviceIcon
  look: Look
  onChange: (look: Look) => void
  className?: string
}

/** A pencil that opens the name and the icon of a device. Changes apply at once. */
export function DeviceEditor({ name, ownName, icon, look, onChange, className }: DeviceEditorProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const changed = look.name.trim() !== '' || look.icon !== null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={`Change name and icon of ${name}`}
        className={cn(
          'flex size-10 cursor-pointer items-center justify-center rounded-md border border-transparent',
          focusRing,
          className,
        )}
      >
        <PencilIcon aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" aria-label={`Name and icon of ${name}`} className="w-72">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            setOpen(false)
          }}
        >
          <Field label="Name:" htmlFor={`${id}-name`}>
            <Input
              ref={input}
              id={`${id}-name`}
              value={look.name}
              placeholder={ownName}
              maxLength={40}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => onChange({ ...look, name: event.target.value })}
            />
          </Field>
          <div>
            <p id={`${id}-icon`} className="mb-2">
              Icon:
            </p>
            <ChoiceGroup
              aria-labelledby={`${id}-icon`}
              value={icon}
              onValueChange={(next) => onChange({ ...look, icon: next })}
              className="grid grid-cols-6 gap-1"
            >
              {Object.entries(DEVICE_ICONS).map(([key, { Icon, name }]) => (
                <ChoiceItem key={key} value={key} aria-label={name} title={name} className="h-10 justify-center px-0">
                  <Icon aria-hidden className="size-5" />
                </ChoiceItem>
              ))}
            </ChoiceGroup>
          </div>
          {changed && (
            <Button
              size="sm"
              onClick={() => {
                onChange({ name: '', icon: null })
                // This button is about to go; the focus must not go with it.
                input.current?.focus()
              }}
            >
              Back to “{ownName}”
            </Button>
          )}
        </form>
      </PopoverContent>
    </Popover>
  )
}
