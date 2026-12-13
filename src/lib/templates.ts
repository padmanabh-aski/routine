import type { Block, Category, DayType } from '../types'

export interface Template {
  id: string
  name: string
  description: string
  dayType: DayType
  blocks: Array<Omit<Block, 'id'>>
}

const b = (start: number, end: number, title: string, category: Category, details?: string): Omit<Block, 'id'> => ({
  start,
  end,
  title,
  category,
  details,
})

export const TEMPLATES: Template[] = [
  {
    id: 'workday',
    name: 'Typical workday',
    description: 'Morning routine, two deep work blocks, and a hard stop.',
    dayType: 'weekday',
    blocks: [
      b(420, 450, 'Wake up', 'personal'),
      b(450, 495, 'Exercise', 'health'),
      b(495, 525, 'Breakfast', 'meal'),
      b(540, 720, 'Deep focus', 'focus', 'Phone in another room. One task only.'),
      b(720, 765, 'Lunch', 'meal'),
      b(780, 840, 'Admin & email', 'admin'),
      b(840, 990, 'Deep focus', 'focus'),
      b(990, 1005, 'Break', 'personal'),
      b(1005, 1050, 'Wrap up the day', 'admin', 'Tomorrow’s first task, inbox to zero.'),
      b(1140, 1185, 'Dinner', 'meal'),
    ],
  },
  {
    id: 'light',
    name: 'Light day',
    description: 'One focus block, admin, and room to breathe.',
    dayType: 'weekday',
    blocks: [
      b(540, 660, 'One deep focus block', 'focus'),
      b(660, 675, 'Break', 'personal'),
      b(675, 720, 'Admin', 'admin'),
      b(720, 780, 'Lunch', 'meal'),
      b(780, 900, 'Errands & open time', 'personal'),
    ],
  },
  {
    id: 'weekend',
    name: 'Slow weekend',
    description: 'A late start, a walk, and something you actually want to do.',
    dayType: 'weekend',
    blocks: [
      b(510, 600, 'Slow morning', 'personal'),
      b(600, 660, 'Long walk', 'health'),
      b(660, 750, 'Project time', 'focus'),
      b(750, 795, 'Lunch', 'meal'),
      b(795, 900, 'Free time', 'personal'),
      b(1110, 1155, 'Dinner', 'meal'),
      b(1260, 1305, 'Wind down', 'health', 'Screens off, book on.'),
    ],
  },
]

export const templateById = (id: string): Template | undefined => TEMPLATES.find((template) => template.id === id)
