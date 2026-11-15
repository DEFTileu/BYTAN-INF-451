import { render } from '@testing-library/react'
import { vi, type Mock } from 'vitest'

import { fixture, NOW } from './fixtures'
import { PlanPane } from './PlanPane'
import type { PlanActions, PlanPaneProps, PlanViewX } from './types'

type Spies = { [K in keyof PlanActions]-?: Mock }

export function spies(): Spies {
  return {
    onOp: vi.fn(),
    onSelectTerm: vi.fn(),
    onUndo: vi.fn(),
    onFinalize: vi.fn(),
    onRefreshSeats: vi.fn(),
    onApplyRepair: vi.fn(),
    onDismissRepair: vi.fn(),
    onShowAlternatives: vi.fn(),
    onSelectAlternative: vi.fn(),
    onToggleChecklistRow: vi.fn(),
    onRequestElectiveOptions: vi.fn(),
    onEditRegistered: vi.fn(),
  }
}

/** Renders the pane on a fixture, with every callback a spy; `view` patches the fixture's plan. */
export function renderPane(
  id = 'midway',
  overrides: Partial<PlanPaneProps> = {},
  view: Partial<PlanViewX> = {},
) {
  const f = fixture(id)
  const actions = spies()
  const props: PlanPaneProps = {
    ...actions,
    status: f.status,
    view: f.view && { ...f.view, ...view },
    terms: f.terms,
    language: 'ru',
    undoLabel: f.undoLabel ?? null,
    now: NOW,
    ...overrides,
  }
  const utils = render(<PlanPane {...props} />)
  return { ...utils, actions, props }
}
