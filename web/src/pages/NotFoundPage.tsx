import { Link } from 'react-router';
import { PageHeader } from '../components/ui.tsx';

export function NotFoundPage() {
  return (
    <div>
      <PageHeader title="Page not found" />
      <Link to="/videos" className="text-brand underline">
        Go to Videos
      </Link>
    </div>
  );
}
