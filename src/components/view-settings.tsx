import { useId } from 'react'
import { MonitorIcon, MoonIcon, SettingsIcon, SunIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../lib/cn'
import { DESKTOP } from '../platform'
import { THEMES, setView, useView } from '../state/view'
import type { Theme } from '../state/view'
import { AppUpdateSettings } from './app-update'
import { SETTINGS_BUTTON } from './settings-button'
import { ChoiceGroup, ChoiceItem, Label, Popover, PopoverContent, PopoverTrigger, Switch } from './ui'
import { buttonVariants } from './ui/variants'

const THEME_LOOKS: Record<Theme, { Icon: LucideIcon; name: string }> = {
  system: { Icon: MonitorIcon, name: 'System' },
  light: { Icon: SunIcon, name: 'Light' },
  dark: { Icon: MoonIcon, name: 'Dark' },
}

/** A gear that opens the settings of the page itself. Changes apply at once. */
export function ViewSettings({ className }: { className?: string }) {
  const id = useId()
  const { theme, instructions } = useView()
  return (
    <Popover>
      <PopoverTrigger
        id={SETTINGS_BUTTON}
        aria-label="Settings"
        title="Settings"
        className={buttonVariants({ className: cn('w-10 px-0', className) })}
      >
        <SettingsIcon aria-hidden className="size-5" />
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Settings" className="flex w-72 flex-col gap-4">
        <div>
          <p id={`${id}-theme`} className="mb-2">
            Theme:
          </p>
          <ChoiceGroup
            aria-labelledby={`${id}-theme`}
            value={theme}
            onValueChange={(next) => setView({ theme: next as Theme })}
            className="grid grid-cols-3 gap-2"
          >
            {THEMES.map((value) => {
              const { Icon, name } = THEME_LOOKS[value]
              return (
                <ChoiceItem key={value} value={value} className="flex-col justify-center gap-1 px-0 text-sm leading-5">
                  <Icon aria-hidden className="size-5" />
                  {name}
                </ChoiceItem>
              )
            })}
          </ChoiceGroup>
        </div>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor={`${id}-instructions`} className="mb-0 cursor-pointer">
            Show instructions
          </Label>
          <Switch
            id={`${id}-instructions`}
            checked={instructions}
            onCheckedChange={(checked) => setView({ instructions: checked })}
          />
        </div>
        {DESKTOP && <AppUpdateSettings />}
      </PopoverContent>
    </Popover>
  )
}
