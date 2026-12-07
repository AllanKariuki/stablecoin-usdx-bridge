import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import BudgetBar from '../components/BudgetBar';
import GoalsTab from '../pages/planning/GoalsTab';
import PlanningTransactionsTab from '../pages/planning/PlanningTransactionsTab';
import { renderSignedIn } from '../test/auth';

const { planning } = vi.hoisted(() => ({
  planning: { goals: vi.fn(), contribute: vi.fn(), transactions: vi.fn(), setCategory: vi.fn() },
}));
vi.mock('@damp/web-shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@damp/web-shared/api')>();
  return { ...actual, planningApi: { ...actual.planningApi, ...planning } };
});

describe('planning', () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it.each([
    [50, 'ok'],
    [79.9, 'ok'],
    [80, 'warn'],
    [99, 'warn'],
    [100, 'danger'],
    [140, 'danger'],
  ])('shows a budget at %s%% as %s', (pct, tone) => {
    render(<BudgetBar pct={pct} label="Groceries budget" />);
    expect(screen.getByRole('progressbar', { name: 'Groceries budget' })).toHaveAttribute('data-tone', tone);
  });

  it('contributes to a goal with an idempotency key', async () => {
    planning.goals.mockResolvedValue({ goals: [{ id: 'goal_1', name: 'Laptop', walletId: 'w1', currency: 'USD', targetAmount: '1000.00', targetDate: null, saved: '100.00', pct: 10, status: 'ACTIVE' }] });
    planning.contribute.mockResolvedValue({});
    renderSignedIn(<GoalsTab />, ['customer']);

    await userEvent.click(await screen.findByRole('button', { name: 'Add money' }));
    await userEvent.type(await screen.findByLabelText('Amount'), '25');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add money' }).pop()!);

    await waitFor(() => expect(planning.contribute).toHaveBeenCalledWith('goal_1', '25', expect.stringMatching(/\S+/)));
  });

  it('recategorising a payment calls the override API', async () => {
    planning.transactions.mockResolvedValue({
      month: '2026-12',
      transactions: [{ intentId: 'pi_1', category: 'UTILITIES', amount: '30.00', currency: 'KES', counterparty: 'Kenya Power', settledAt: '2026-12-03T10:00:00Z' }],
    });
    planning.setCategory.mockResolvedValue({});
    renderSignedIn(<PlanningTransactionsTab />, ['customer']);

    await userEvent.selectOptions(await screen.findByLabelText('Category for Kenya Power'), 'SHOPPING');
    await waitFor(() => expect(planning.setCategory).toHaveBeenCalledWith('pi_1', 'SHOPPING'));
  });
});
