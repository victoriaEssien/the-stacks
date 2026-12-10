import type { NavigationScheme } from '@/three';
import { Panel } from '@/components/ui';

export interface HelpPanelProps {
  /** Which set of controls the reader actually has. */
  navigation?: NavigationScheme;
  onClose: () => void;
}

const POINTER_CONTROLS: [string, string][] = [
  ['Click the room', 'Hand the mouse to the library'],
  ['Move the mouse', 'Look around, up and down as well as left and right'],
  [
    'W A S D / arrows',
    'Walk. The keys in the corner light up, and you can hold them with the mouse too',
  ],
  ['V', 'Switch between your own eyes and following your avatar'],
  ['C', 'Kneel, to read the lower shelves. C again to stand'],
  ['Click a book', 'Open what you wrote about it'],
  ['Click the box on the desk', 'Leave a suggestion'],
  ['Esc', 'Release the mouse, or close a panel'],
];

const TOUCH_CONTROLS: [string, string][] = [
  ['Joystick', 'Walk, bottom left'],
  ['Drag', 'Look around from where you are standing'],
  ['Tap anywhere', 'Walk over to that spot'],
  ['Tap a book', 'Open what you wrote about it'],
  ['Tap the box on the desk', 'Leave a suggestion'],
  ['Pinch', 'Lean in, to read a cover without walking into the shelf'],
  ['Camera', 'Switch between your own eyes and following your avatar'],
  ['Kneel', 'Get down to the lower shelves. Tap it again to stand'],
];

/** What the room does, for anyone who would rather be told than guess. */
export const HelpPanel = ({ navigation = 'pointer-lock', onClose }: HelpPanelProps) => (
  <Panel title="Finding your way" subtitle="Nothing here is hidden." onClose={onClose}>
    <dl className="space-y-3">
      {(navigation === 'touch' ? TOUCH_CONTROLS : POINTER_CONTROLS).map(([keys, what]) => (
        <div key={keys} className="flex items-baseline gap-4">
          <dt className="w-28 shrink-0 text-sm text-brass sm:w-40">{keys}</dt>
          <dd className="text-sm text-parchment-dim">{what}</dd>
        </div>
      ))}
    </dl>

    <p className="mt-6 border-t border-ink-600 pt-4 text-sm leading-relaxed text-parchment-dim">
      Every section of the stacks has a sign: what has been read, what is waiting to be read, what
      was not finished, and any shelves of my own. What I am reading now sits on the front desk. The
      windows show the time and the weather where I am. If walking around is not for you, switch to
      list view: everything is reachable there too.
    </p>
  </Panel>
);
