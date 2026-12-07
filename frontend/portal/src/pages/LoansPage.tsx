import { Route, Routes } from 'react-router-dom';
import { NotFoundPage } from '@damp/web-shared/pages';
import { NavTabs, PageHeader } from '@damp/web-shared/ui';
import ApplyTab from './loans/ApplyTab';
import LoanDetail from './loans/LoanDetail';
import LoansList from './loans/LoansList';
import ScoreTab from './loans/ScoreTab';

export default function LoansPage() {
  return (
    <>
      <PageHeader eyebrow="Loans" title="Loans" description="Borrow against your account history, and repay on your own schedule." />
      <NavTabs
        tabs={[
          { to: '/loans', label: 'My loans', end: true },
          { to: '/loans/apply', label: 'Apply' },
          { to: '/loans/score', label: 'Credit score' },
          { to: '/loans/history', label: 'History' },
        ]}
      />
      <Routes>
        <Route index element={<LoansList closed={false} />} />
        <Route path="history" element={<LoansList closed />} />
        <Route path="apply" element={<ApplyTab />} />
        <Route path="score" element={<ScoreTab />} />
        <Route path=":loanId" element={<LoanDetail />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
