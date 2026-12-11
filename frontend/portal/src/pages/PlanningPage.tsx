import { Route, Routes } from 'react-router-dom';
import { NotFoundPage } from '@damp/web-shared/pages';
import { NavTabs, PageHeader } from '@damp/web-shared/ui';
import OverviewTab from './planning/OverviewTab';
import BudgetsTab from './planning/BudgetsTab';
import GoalsTab from './planning/GoalsTab';
import InsightsTab from './planning/InsightsTab';
import PlanningTransactionsTab from './planning/PlanningTransactionsTab';

export default function PlanningPage() {
  return (
    <>
      <PageHeader eyebrow="Planning" title="Planning" description="Budget what you spend, save towards goals, and see where your money goes." />
      <NavTabs
        tabs={[
          { to: '/planning', label: 'Overview', end: true },
          { to: '/planning/budgets', label: 'Budgets' },
          { to: '/planning/goals', label: 'Goals' },
          { to: '/planning/insights', label: 'Insights' },
          { to: '/planning/transactions', label: 'Transactions' },
        ]}
      />
      <Routes>
        <Route index element={<OverviewTab />} />
        <Route path="budgets" element={<BudgetsTab />} />
        <Route path="goals" element={<GoalsTab />} />
        <Route path="insights" element={<InsightsTab />} />
        <Route path="transactions" element={<PlanningTransactionsTab />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
