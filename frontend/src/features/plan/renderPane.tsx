import { render } from '@testing-library/react'
import { vi, type Mock } from 'vitest'

import { fixture, NOW } from './fixtures'
import { PlanPane } from './PlanPane'
import type { PlanView } from '@/api/types'

import type { PlanActions, PlanPaneProps } from './types'

type Spies = { [K in keyof PlanActions]-?: Mock }

export function spies(): Spies {
  return {
    onOp: vi.fn(),
    onSelectTerm: vi.fn(),
    onUndo: vi.fn(),
    onFinalize: vi.fn(),
    onRefreshSeats: vi.fn(),
    onApplyRepair: vi.fn(),
    onShowAlternatives: vi.fn(),
    onSelectAlternative: vi.fn(),
    onToggleChecklistRow: vi.fn(),
    onRequestElectiveOptions: vi.fn(),
    onRequestSections: vi.fn(),
    onRequestFacts: vi.fn(),
    onPreviewPin: vi.fn(),
  }
}

/** Renders the pane on a fixture, with every callback a spy; `view` patches the fixture's plan. */
export function renderPane(
  id = 'midway',
  overrides: Partial<PlanPaneProps> = {},
  view: Partial<PlanView> = {},
) {
  const f = fixture(id)
  const actions = spies()
  const props: PlanPaneProps = {
    ...actions,
    status: f.status,
    view: f.view && { ...f.view, ...view },
    terms: f.terms,
    language: 'ru',
    results: f.results,
    now: NOW,
    ...overrides,
  }
  const utils = render(<PlanPane {...props} />)
  return { ...utils, actions, props }
}
